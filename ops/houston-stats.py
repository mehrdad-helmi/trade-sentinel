"""Publish only allowlisted Docker status and Linux counters to a read-only mount."""
import json
import os
import subprocess
import time
from pathlib import Path

NAMES = {
    "trade-sentinel-sentinel-1": "production",
    "trade-sentinel-staging-sentinel-1": "staging",
    "houston-houston-1": "houston",
    "chita-postgres": "postgres",
}
FORMAT = ("{{.Name}} {{.Id}} {{.State.Pid}} {{.State.Status}} "
          "{{if .State.Health}}{{.State.Health.Status}}{{else}}unknown{{end}} "
          "{{.RestartCount}} {{.State.StartedAt}}")


def counters(pid, identity):
    proc = Path("/proc") / pid
    path = (proc / "cgroup").read_text().strip().split("::")[-1]
    if path != f"/system.slice/docker-{identity}.scope":
        raise ValueError("Container changed during sampling")
    group = Path("/sys/fs/cgroup" + path)
    cpu = dict(line.split() for line in (group / "cpu.stat").read_text().splitlines())
    quota, period = (group / "cpu.max").read_text().split()
    cores = len(os.sched_getaffinity(int(pid)))
    if quota != "max":
        cores = min(cores, int(quota) / int(period))
    memory = int((group / "memory.current").read_text())
    cap = (group / "memory.max").read_text().strip()
    rx = tx = reads = writes = 0
    for line in (proc / "net/dev").read_text().splitlines()[2:]:
        interface, numbers = line.split(":")
        if interface.strip() != "lo":
            parts = numbers.split()
            rx += int(parts[0])
            tx += int(parts[8])
    for line in (group / "io.stat").read_text().splitlines():
        io = dict(item.split("=") for item in line.split()[1:])
        reads += int(io.get("rbytes", 0))
        writes += int(io.get("wbytes", 0))
    return dict(cpu=int(cpu["usage_usec"]), cores=cores, memory=memory,
                cap=None if cap == "max" else int(cap),
                tasks=int((group / "pids.current").read_text()),
                rx=rx, tx=tx, reads=reads, writes=writes)


def system_metrics(previous):
    # Count user through steal. Guest ticks are already included in user/nice.
    ticks = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
    total, idle = sum(ticks), ticks[3] + ticks[4]
    old_total, old_idle = previous.get("host", (total, idle))
    previous["host"] = (total, idle)
    cpu = None
    if total > old_total:
        cpu = 100 * max(0, min(1, 1 - (idle - old_idle) / (total - old_total)))
    mem = {}
    for line in Path("/proc/meminfo").read_text().splitlines():
        key, value, *_ = line.split()
        mem[key[:-1]] = int(value) * 1024
    disk = os.statvfs("/")
    return dict(cores=os.cpu_count(), cpuPct=cpu, load=os.getloadavg()[0],
                uptime=float(Path("/proc/uptime").read_text().split()[0]),
                memory=mem["MemTotal"], available=mem["MemAvailable"],
                memoryPct=100 * (1 - mem["MemAvailable"] / mem["MemTotal"]),
                swap=mem["SwapTotal"], swapUsed=mem["SwapTotal"] - mem["SwapFree"],
                disk=disk.f_blocks * disk.f_frsize, free=disk.f_bavail * disk.f_frsize,
                diskPct=100 * (1 - disk.f_bfree / disk.f_blocks))


def sample(previous):
    # The Docker client never returns environment variables, labels or volumes.
    result = subprocess.run(["docker", "inspect", "--type=container", "--format", FORMAT,
                             *NAMES], capture_output=True, text=True, timeout=5)
    if not result.stdout.strip():
        raise RuntimeError("Container status unavailable")
    now = time.monotonic()
    rows = {key: {"state": "missing"} for key in NAMES.values()}
    for line in result.stdout.splitlines():
        name, identity, pid, state, health, restarts, started = line.split()
        key = NAMES[name.lstrip("/")]
        row = dict(state=health if state == "running" else state,
                   restarts=int(restarts), started=started)
        rows[key] = row
        if state != "running":
            continue
        try:
            data = counters(pid, identity)
            old, then, last = previous.get(key, (None, 0, None))
            previous[key] = (started, now, data)
            cpu = data["cpu"]
            row.update({k: v for k, v in data.items() if k != "cpu"})
            if old == started and 0 < now - then < 35 and cpu >= last["cpu"]:
                row["cpuPct"] = (cpu - last["cpu"]) / ((now - then) * 10000 * data["cores"])
        except (OSError, ValueError, KeyError):
            row["state"] = "unknown"
    return {"at": time.time_ns() // 1000000, "rows": rows, "system": system_metrics(previous)}


def main():
    previous = {}
    directory = Path("/opt/houston/metrics")
    temp = directory / ".next"
    while True:
        start = time.monotonic()
        try:
            temp.write_text(json.dumps(sample(previous)))
            temp.chmod(0o644)
            temp.replace(directory / "latest.json")
        except (OSError, RuntimeError, subprocess.TimeoutExpired, ValueError):
            print("Container sample unavailable", flush=True)
        time.sleep(max(1, 10 - (time.monotonic() - start)))


if __name__ == "__main__":
    main()
