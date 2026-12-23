import type { Database } from "../database.ts";
export function notifier(db: Database, token?: string, chat?: string) {
  let busy = false;
  return async () => {
    if (!token || !chat || busy) return;
    busy = true;
    try {
      // Wait for the last replay batch. Never announce a historical outage as current.
      const pending = await db.all<{
        incident: string;
        recovery: boolean;
        condition: string;
        opened: Date;
        ended: Date | null;
      }>(`
 SELECT n.incident,n.recovery,i.condition,i.opened,i.ended FROM notices n JOIN incidents i ON i.id=n.incident
 WHERE n.sent IS NULL AND n.due<=now() AND (
 (NOT n.recovery AND i.ended IS NULL) OR
 (n.recovery AND EXISTS (SELECT 1 FROM notices a WHERE a.incident=i.id AND NOT a.recovery AND a.sent IS NOT NULL)))
 AND EXISTS (SELECT 1 FROM latest WHERE NOT replaying AND sampled>now()-interval '45 seconds')
 ORDER BY n.due LIMIT 5`);
      for (const n of pending) {
        const message =
          (n.recovery ? "Recovered" : "Incident") +
          " · " +
          n.condition +
          "\nStarted " +
          n.opened.toISOString() +
          (n.ended
            ? "\nDuration " +
              Math.round((+n.ended - +n.opened) / 1000) +
              " seconds"
            : "");
        let ok = false;
        try {
          const res = await fetch(
            "https://api.telegram.org/bot" + token + "/sendMessage",
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ chat_id: chat, text: message }),
              signal: AbortSignal.timeout(6000),
            },
          );
          ok = res.ok && (await res.json()).ok === true;
        } catch {}
        await db.query(
          `UPDATE notices SET sent=CASE WHEN $3 THEN now() END,attempts=attempts+1,
 due=now()+least(900,10*power(2,least(attempts,7)))*interval '1 second' WHERE incident=$1 AND recovery=$2`,
          n.incident,
          n.recovery,
          ok,
        );
      }
    } finally {
      busy = false;
    }
  };
}
