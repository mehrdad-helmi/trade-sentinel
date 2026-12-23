import { readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
async function read(name: string) {
  return readFile("/sys/fs/cgroup/" + name, "utf8").catch(() => "");
}
export function resources() {
  let wall = performance.now(),
    cpu = process.cpuUsage(),
    prior: number | undefined;
  return async () => {
    const [stat, max, current, limit] = await Promise.all(
      ["cpu.stat", "cpu.max", "memory.current", "memory.max"].map(read),
    );
    const now = performance.now(),
      elapsed = (now - wall) * 1000,
      usage = process.cpuUsage();
    const processPct =
      ((usage.user + usage.system - cpu.user - cpu.system) * 100) / elapsed;
    cpu = usage;
    wall = now;
    const [quota, period] = max.trim().split(" ");
    const cores =
      quota === "max"
        ? availableParallelism()
        : Math.min(availableParallelism(), Number(quota) / Number(period));
    const consumed = Number(stat.match(/usage_usec (\d+)/)?.[1]);
    const pct =
      prior !== undefined && cores > 0
        ? ((consumed - prior) * 100) / (cores * elapsed)
        : NaN;
    prior = consumed;
    const cap = Number(limit);
    return {
      cpu: processPct,
      ram: process.memoryUsage().rss / 1048576,
      cpuPct: Number.isFinite(pct) && pct >= 0 ? pct : null,
      memoryLimit: cap > 0 ? cap / 1048576 : null,
      memoryPct:
        cap > 0 && current.trim() ? (Number(current) * 100) / cap : null,
    };
  };
}
