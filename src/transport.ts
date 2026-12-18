import { validSymbol } from "./pairs.ts";
import { parse, type Bar } from "./engine.ts";

// One bounded queue for discovery, history warm-up, recovery and backtests.
export const traffic = { calls: 0, mb: 0, stream: 0, limited: 0 };
let queue = Promise.resolve(),
  next = 0,
  pending = 0,
  failures = 0;
export async function request(url: URL) {
  if (pending >= 100) throw Error("Market queue full");
  pending++;
  const run = queue.then(async () => {
    const delay = next - Date.now();
    if (delay > 30000) throw Error("Market cooldown");
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    next = Date.now() + 1100;
    traffic.calls++;
    const res = await fetch(url, { signal: AbortSignal.timeout(8500) });
    if (res.status === 429) {
      traffic.limited++;
      const wait = Number(res.headers.get("retry-after"));
      next =
        Date.now() +
        Math.max(
          Number.isFinite(wait) ? wait : 0,
          Math.min(300, 30 * 2 ** failures++),
        ) *
          1000;
    }
    if (!res.ok) throw Error("Nobitex HTTP " + res.status);
    failures = 0;
    const raw = await res.text();
    traffic.mb += Buffer.byteLength(raw) / 1048576;
    return JSON.parse(raw);
  });
  queue = run
    .then(
      () => {},
      () => {},
    )
    .finally(() => {
      pending--;
    });
  return run;
}

export function publication(push: any, now: number) {
  const match = /^public:candle-([A-Z0-9_]+)-5$/.exec(push?.channel);
  if (!match || !validSymbol(match[1])) return;
  const raw = push.pub?.data;
  const data = typeof raw === "string" ? JSON.parse(raw) : raw;
  const row = Object.fromEntries(
    ["t", "o", "h", "l", "c", "v"].map((k) => [k, [data?.[k]]]),
  );
  const [bar] = parse({ ...row, s: "ok" }, 300, now, 1);
  return { symbol: match[1], bar };
}

// Public Centrifugo JSON protocol. A 5m channel supplies the live quote.
// REST reconciles the final OHLCV at interval boundaries and after gaps.
export function stream(onBar: (s: string, b: Bar) => void) {
  let socket: WebSocket | undefined,
    attempt = 0,
    id = 0,
    ready = false,
    stopped = false;
  let desired = new Set<string>();
  let retry: NodeJS.Timeout | undefined, watch: NodeJS.Timeout | undefined;
  const subscribed = new Set<string>();
  function send(cmd: object) {
    socket?.send(JSON.stringify({ id: ++id, ...cmd }));
  }
  function sync() {
    if (!ready) return;
    for (const s of subscribed)
      if (!desired.has(s)) {
        send({ unsubscribe: { channel: "public:candle-" + s + "-5" } });
        subscribed.delete(s);
      }
    for (const s of desired)
      if (!subscribed.has(s) && subscribed.size < 440) {
        send({ subscribe: { channel: "public:candle-" + s + "-5" } });
        subscribed.add(s);
      }
  }
  function connect() {
    if (stopped || socket || retry || !desired.size) return;
    const ws = (socket = new WebSocket(
      "wss://ws.nobitex.ir/connection/websocket",
    ));
    function timeout() {
      clearTimeout(watch);
      watch = setTimeout(() => ws.close(), 45000);
    }
    timeout();
    ws.onopen = () => send({ connect: {} });
    ws.onmessage = (e) => {
      timeout();
      traffic.mb += Buffer.byteLength(String(e.data)) / 1048576;
      for (const line of String(e.data).split("\n")) {
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (!Object.keys(msg).length) ws.send("{}");
          else if (msg.connect) {
            ready = true;
            traffic.stream = 1;
            attempt = 0;
            sync();
          } else if (msg.error && ready)
            continue; // Rejected subscriptions use REST until reconnect.
          else if (msg.error || msg.push?.disconnect) {
            ws.close();
            return;
          } else if (msg.push?.pub) {
            const event = publication(msg.push, Math.floor(Date.now() / 1000));
            if (event && desired.has(event.symbol))
              onBar(event.symbol, event.bar);
          }
        } catch {
          /* Ignore malformed publications. The REST timeout still applies. */
        }
      }
    };
    ws.onerror = () => ws.close();
    ws.onclose = () => {
      clearTimeout(watch);
      socket = undefined;
      ready = false;
      traffic.stream = 0;
      subscribed.clear();
      if (!stopped)
        retry = setTimeout(
          () => {
            retry = undefined;
            connect();
          },
          Math.min(60000, 1000 * 2 ** attempt++) + Math.random() * 800,
        );
    };
  }
  return {
    watch(symbols: string[]) {
      desired = new Set(symbols);
      connect();
      sync();
    },
    stop() {
      stopped = true;
      clearTimeout(watch);
      clearTimeout(retry);
      socket?.close();
    },
  };
}
