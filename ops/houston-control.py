"""One request per private systemd socket connection. No shell or Docker passthrough."""
import fcntl
import json
import subprocess
import sys

APPS = {
    "production": ("trade-sentinel-sentinel-1", "/run/sentinel-release.lock"),
    "staging": ("trade-sentinel-staging-sentinel-1", "/run/sentinel-staging-release.lock"),
}
ACTIONS = {"stop": "stop", "resume": "start", "restart": "restart"}
FORMAT = "{{.Id}} {{.Name}} {{.State.Status}} {{.State.StartedAt}}"


def docker(*args, timeout=4):
    return subprocess.run(
        ["/usr/bin/docker", *args], timeout=timeout, check=True, text=True,
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
    ).stdout.strip()


def execute(request, reply):
    service, action = request["service"], request["action"]
    name, path = APPS[service]
    verb = ACTIONS[action]
    with open(path, "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        identity, actual, state, started = docker(
            "inspect", "--type=container", "--format", FORMAT, name,
        ).split()
        expected = "exited" if verb == "start" else "running"
        if actual != "/" + name or started != request["started"] or state != expected:
            reply("conflict")
            return
        print(service, action, "requested", file=sys.stderr, flush=True)
        try:
            docker(verb, identity, timeout=50)
        except (OSError, subprocess.SubprocessError):
            print(service, action, "failed", file=sys.stderr)
            reply("unavailable")
            return
        print(service, action, "completed", file=sys.stderr)
        reply("completed")


def main():
    def reply(status):
        print(status, flush=True)
    try:
        request = json.loads(sys.stdin.buffer.readline(512))
        execute(request, reply)
    except BlockingIOError:
        reply("conflict")
    except (KeyError, TypeError, ValueError, OSError, subprocess.SubprocessError):
        reply("unavailable")


if __name__ == "__main__":
    main()
