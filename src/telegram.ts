import { i18n } from "./i18n.ts";
import type { accounts } from "./accounts.ts";
export function telegramBot(
  token: string | undefined,
  users: ReturnType<typeof accounts>,
  refresh: (uid: number) => void,
) {
  const status = new Map<number, string>();
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let failed = false;
  let offset = 0,
    username = "",
    polling = false;
  const call = async (method: string, body: object) => {
    if (!token) throw Error("Missing token");
    const response = await fetch(
      "https://api.telegram.org/bot" + token + "/" + method,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(method === "getUpdates" ? 30000 : 8000),
        ]),
      },
    );
    const json = await response.json();
    if (!response.ok || !json.ok) throw Error("Telegram unavailable");
    return json.result;
  };
  const queues = new Map<number, Promise<boolean>>();
  async function send(uid: number, text: string) {
    const chat = await users.chat(uid);
    if (!token || !chat) return Promise.resolve(false);
    const pending = (queues.get(uid) ?? Promise.resolve(true)).then(
      async () => {
        if ((await users.chat(uid)) !== chat) return false;
        let ok = false;
        try {
          await call("sendMessage", { chat_id: chat, text });
          ok = true;
        } catch {}
        if ((await users.chat(uid)) === chat) {
          status.set(uid, ok ? "Sent" : "Failed");
          refresh(uid);
        }
        return ok;
      },
    );
    queues.set(uid, pending);
    return pending;
  }
  async function poll() {
    if (!token) return;
    try {
      if (!username) username = (await call("getMe", {})).username;
      const updates = await call("getUpdates", {
        offset,
        timeout: 20,
        allowed_updates: ["message"],
      });
      if (!polling) console.info("Telegram polling connected.");
      polling = true;
      failed = false;
      for (const u of updates) {
        const uid = await users.bind(u.message);
        offset = u.update_id + 1;
        if (uid) {
          refresh(uid);
          void send(
            uid,
            i18n((await users.profile(uid)).language).t("bot.connected"),
          );
        }
      }
    } catch {
      if (controller.signal.aborted) return;
      polling = false;
      if (!failed)
        console.warn(
          "Telegram polling failed. Check bot access, webhook and other pollers.",
        );
      failed = true;
    }
    if (!controller.signal.aborted)
      timer = setTimeout(poll, polling ? 500 : 10000);
  }
  return {
    poll,
    pollingStatus: (): "Disabled" | "Waiting" | "Connected" | "Failed" =>
      !token
        ? "Disabled"
        : polling
          ? "Connected"
          : failed
            ? "Failed"
            : "Waiting",
    stop() {
      clearTimeout(timer);
      controller.abort();
    },
    send,
    async unlink(uid: number) {
      await users.disconnect(uid);
      status.delete(uid);
      refresh(uid);
    },
    async link(uid: number) {
      if (!username || (await users.chat(uid))) return;
      return "https://t.me/" + username + "?start=" + (await users.issue(uid));
    },
    async info(uid: number) {
      const chat = await users.chat(uid);
      return {
        bot: !!token,
        telegram: !!token && !!chat,
        chatSuffix: chat?.slice(-4),
        delivery: token && chat ? (status.get(uid) ?? "Configured") : "Off",
      };
    },
  };
}
