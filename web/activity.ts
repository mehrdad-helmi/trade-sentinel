import { useEffect } from "react";
import { post } from "./account";
export function useActivity(uid: number) {
  useEffect(() => {
    let last = 0;
    function record() {
      if (document.visibilityState !== "visible" || Date.now() - last < 30000)
        return;
      last = Date.now();
      void post("activity", { uid }).catch(() => {});
    }
    record();
    const events = ["visibilitychange", "pointerdown", "keydown", "wheel"];
    for (const event of events)
      document.addEventListener(event, record, { passive: true });
    return () => {
      for (const event of events) document.removeEventListener(event, record);
    };
  }, [uid]);
}
