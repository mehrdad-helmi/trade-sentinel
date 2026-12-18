import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { useCopy } from "./account";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Capture before React mounts or the account request finishes.
let pending: InstallEvent | undefined;
let installed = false;
const display = window.matchMedia("(display-mode: standalone)");
const ios =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () =>
  installed ||
  display.matches ||
  !!(navigator as Navigator & { standalone?: boolean }).standalone;
const changed = () =>
  window.dispatchEvent(new Event("sentinel-install-change"));
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  pending = event as InstallEvent;
  installed = false;
  changed();
});
window.addEventListener("appinstalled", () => {
  installed = true;
  pending = undefined;
  changed();
});
const snooze = "sentinel.installAfter";
const week = 7 * 24 * 60 * 60 * 1000;
export function Install({
  offer,
  settings,
}: {
  offer: boolean;
  settings: boolean;
}) {
  const { t } = useCopy();
  const [visible, show] = useState(false);
  const [hidden, hide] = useState(standalone);
  const [prompt, setPrompt] = useState(pending);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    function update() {
      hide(standalone());
      setPrompt(pending);
      if (standalone()) show(false);
    }
    window.addEventListener("sentinel-install-change", update);
    display.addEventListener("change", update);
    update();
    return () => {
      window.removeEventListener("sentinel-install-change", update);
      display.removeEventListener("change", update);
    };
  }, []);
  useEffect(() => {
    if (
      !offer ||
      hidden ||
      (!prompt && !ios) ||
      Number(localStorage.getItem(snooze)) > Date.now()
    )
      return;
    const timer = setTimeout(() => show(true), 3500);
    return () => clearTimeout(timer);
  }, [offer, hidden, prompt]);
  useEffect(() => {
    const el = dialog.current;
    if (!el || !visible) return;
    el.showModal();
    return () => el.close();
  }, [visible]);
  if (hidden) return null;
  function close() {
    localStorage.setItem(snooze, String(Date.now() + week));
    show(false);
  }
  async function install() {
    if (!prompt) return;
    pending = undefined;
    setPrompt(undefined);
    close();
    try {
      await prompt.prompt();
      if ((await prompt.userChoice).outcome === "accepted") hide(true);
    } catch {
      show(true);
    }
  }
  return (
    <>
      {settings && (
        <button className="selected install-button" onClick={() => show(true)}>
          <Download size={16} />
          {t("install.title")}
        </button>
      )}
      {visible && (
        <dialog
          className="install-dialog"
          ref={dialog}
          aria-labelledby="install-title"
          onCancel={close}
        >
          <img width="64" height="64" src="/icon-192.png" alt="" />
          <h2 id="install-title">{t("install.title")}</h2>
          <p>{t("install.intro")}</p>
          {!prompt && (
            <p className="install-hint">
              {t(ios ? "install.ios" : "install.manual")}
            </p>
          )}
          <footer>
            <button onClick={close}>
              {t(prompt ? "install.later" : "install.close")}
            </button>
            {prompt && (
              <button className="primary" onClick={install}>
                <Download size={17} />
                {t("install.action")}
              </button>
            )}
          </footer>
        </dialog>
      )}
    </>
  );
}
