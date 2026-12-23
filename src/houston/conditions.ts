import type { Reading, Transition } from "./contract.ts";
type Timer = {
  since: number;
  opened?: number;
  good?: number;
  notified?: boolean;
};
export type HealthState = {
  last?: number;
  timers: Record<string, Timer>;
  failures: number;
};
export const initialState = (): HealthState => ({ timers: {}, failures: 0 });
export const resourceLevel = (n: number | null) =>
  n === null
    ? "Unknown"
    : n >= 85
      ? "Critical"
      : n >= 70
        ? "Warning"
        : "Healthy";

// A missing sample cannot clear an incident or establish sustained failure.
export function evaluate(state: HealthState, sample: Reading) {
  const { at, metrics: m, markets } = sample,
    out: Transition[] = [];
  const timers = state.timers;
  if (
    state.last !== undefined &&
    (at - state.last > 16000 || at < state.last)
  ) {
    for (const [key, t] of Object.entries(timers)) {
      if (t.opened === undefined) delete timers[key];
      else delete t.good;
    }
  }
  state.last = at;
  function check(
    key: string,
    bad: boolean | null,
    good: boolean,
    delay: number,
    recovery: number,
    notify = true,
  ) {
    let t = timers[key];
    if (bad) {
      if (!t) t = timers[key] = { since: at };
      delete t.good;
      if (t.opened === undefined && at - t.since >= delay) {
        t.opened = t.since;
        t.notified = notify;
        out.push({
          type: "incident",
          key,
          opened: t.opened,
          ended: null,
          notify,
        });
      }
    } else if (t) {
      if (t.opened === undefined) {
        delete timers[key];
        return;
      }
      if (!good) {
        delete t.good;
        return;
      }
      t.good ??= at;
      if (at - t.good >= recovery) {
        out.push({
          type: "incident",
          key,
          opened: t.opened,
          ended: at,
          notify: !!t.notified,
        });
        delete timers[key];
      }
    }
  }
  for (const [key, n] of [
    ["CPU", m.cpuPct],
    ["Memory", m.memoryPct],
  ] as const)
    check(
      key,
      n === null ? null : n >= 85,
      n !== null && n < 75,
      300000,
      120000,
    );
  const ready = markets.filter((x) => x.stage !== "Starting");
  const down = ready.length > 0 && ready.every((x) => !x.fresh);
  const stalled = ready.length > 0 && ready.every((x) => !x.running);
  check(
    "Market feeds",
    ready.length ? down : null,
    ready.some((x) => x.fresh),
    60000,
    60000,
  );
  check(
    "Analysis engine",
    ready.length ? stalled && !down : null,
    ready.some((x) => x.running),
    120000,
    60000,
  );
  const keys = new Set<string>();
  for (const x of ready) {
    const key = "Pair " + x.symbol;
    keys.add(key);
    check(
      key,
      !x.fresh || !x.running,
      x.fresh && x.running,
      300000,
      60000,
      !down && !stalled,
    );
  }
  for (const key of Object.keys(timers))
    if (
      key.startsWith("Pair ") &&
      !keys.has(key) &&
      !markets.some((x) => "Pair " + x.symbol === key)
    ) {
      const t = timers[key];
      if (t.opened !== undefined)
        out.push({
          type: "incident",
          key,
          opened: t.opened,
          ended: at,
          notify: false,
        });
      delete timers[key];
    }
  return out;
}
export function delivery(
  state: HealthState,
  at: number,
  result: "Accepted" | "Failed" | "Skipped",
): Transition | undefined {
  if (result === "Skipped") return;
  const key = "Telegram delivery";
  if (result === "Failed") {
    if (++state.failures === 3) {
      state.timers[key] = { since: at, opened: at };
      return { type: "incident", key, opened: at, ended: null, notify: true };
    }
  } else {
    state.failures = 0;
    const t = state.timers[key];
    delete state.timers[key];
    if (t)
      return {
        type: "incident",
        key,
        opened: t.since,
        ended: at,
        notify: true,
      };
  }
}
