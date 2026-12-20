import { Skeleton } from "./Skeleton";
import { loadPersianFont } from "./persianFont";
import { mixed } from "./bidi";
import { initialPair } from "../src/pairs";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { Radar, LogOut, Sun, Moon } from "lucide-react";
import type { Profile, Language } from "../src/accounts";
import type { Dashboard } from "../src/model";
import { languages, i18n, isLanguage } from "../src/i18n";
import type { Side } from "../src/model";
import type { Stage } from "../src/engine";
import "@fontsource-variable/vazirmatn";
export const MarketContext = createContext(initialPair);
const Locale = createContext<Language>("en");
export function useCopy() {
  const copy = i18n(useContext(Locale), useContext(MarketContext));
  return {
    ...copy,
    t: (...args: Parameters<typeof copy.t>) => mixed(copy.t(...args)),
    sideText: (s: Side) => copy.t(s),
    stageText: (s: Stage) => copy.t(s),
    stamp: (time: number) =>
      new Date(time * 1000).toLocaleString(copy.locale, {
        timeZone: "Asia/Tehran",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }),
  };
}
export async function post(url: string, body: unknown = {}) {
  const res = await fetch("/api/" + url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-chita": "local" },
    body: JSON.stringify(body),
  });
  if (res.status === 401) window.dispatchEvent(new Event("expired"));
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
const Theme = createContext(false);
export const useDark = () => useContext(Theme);
function Access({
  language,
  preferences,
  enter,
}: {
  language: Language;
  preferences: ReactNode;
  enter: (p: Profile) => void;
}) {
  const { t, errorText } = useCopy();
  const [signup, flip] = useState(false),
    [busy, wait] = useState(false),
    [err, set] = useState("");
  return (
    <main className="access">
      <article>
        <section>
          <b>
            <Radar /> Chita Trade
          </b>
          {preferences}
        </section>
        <h1>{signup ? t("account.createAccount") : t("account.signIn")}</h1>
        <p>{t("account.monitorIntro")}</p>
        <form
          key={String(signup)}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            wait(true);
            set("");
            try {
              enter(
                await post(signup ? "signup" : "login", {
                  ...Object.fromEntries(f),
                  language,
                }),
              );
            } catch (e) {
              set((e as Error).message);
            } finally {
              wait(false);
            }
          }}
        >
          {signup && (
            <label>
              {t("account.name")}
              <input name="name" autoComplete="name" maxLength={64} required />
            </label>
          )}
          <label>
            {t("account.username")}
            <input
              dir="ltr"
              name="username"
              autoComplete="username"
              maxLength={32}
              pattern="[a-zA-Z0-9._\-]+"
              required
            />
          </label>
          {signup && (
            <small>{t("account.englishLettersNumbersDotUnderscoreOr")}</small>
          )}
          <label>
            {t("account.password")}
            <input
              dir="ltr"
              type="password"
              autoComplete={signup ? "new-password" : "current-password"}
              name="password"
              maxLength={128}
              required
            />
          </label>
          {err && (
            <p role="alert" className="bad">
              {errorText(err)}
            </p>
          )}
          <button disabled={busy} className="primary">
            {signup ? t("account.submitSignup") : t("account.submitLogin")}
          </button>
        </form>
        <button
          onClick={() => {
            flip(!signup);
            set("");
          }}
        >
          {signup
            ? t("account.alreadyRegisteredSignIn")
            : t("account.newHereCreateAccount")}
        </button>
      </article>
    </main>
  );
}
export function Account({
  children,
  offlineGuide,
}: {
  offlineGuide: ReactNode;
  children: (
    profile: Profile,
    controls: ReactNode,
    language: ReactNode,
    update: (p: Profile) => void,
  ) => ReactNode;
}) {
  const [offline, setOffline] = useState(false);
  const [p, enter] = useState<Profile | null>(),
    [guest, change] = useState<Language>(() => {
      const value = localStorage.getItem("language");
      return isLanguage(value) ? value : "en";
    }),
    [fail, setFail] = useState(false);
  const language = p?.language ?? guest,
    { dir, t } = i18n(language);
  const [dark, setDark] = useState(() => {
    const theme = localStorage.getItem("theme");
    return theme
      ? theme === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;
  });
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    if (language === "fa") void loadPersianFont();
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    localStorage.setItem("language", language);
  }, [language]);
  useEffect(() => {
    let current = true;
    const expired = () => {
      current = false;
      enter(null);
    };
    window.addEventListener("expired", expired);
    fetch("/api/me")
      .then(async (r) => {
        const profile = r.ok ? await r.json() : null;
        if (current) enter(profile);
      })
      .catch(() => {
        if (current) {
          setOffline(true);
          enter(null);
        }
      });
    return () => {
      current = false;
      window.removeEventListener("expired", expired);
    };
  }, []);
  async function update(language: Language) {
    try {
      enter(await post("language", { language }));
      setFail(false);
    } catch {
      setFail(true);
    }
  }
  const switcher = (
    <select
      className="languages"
      aria-label={t("language")}
      value={language}
      onChange={(e) => (p ? update : change)(e.target.value as Language)}
    >
      {Object.entries(languages).map(([code, l]) => (
        <option key={code} value={code} lang={code}>
          {l.name}
        </option>
      ))}
    </select>
  );
  const action = t(dark ? "theme.light" : "theme.dark");
  const preferences = (
    <div className="preferences">
      {switcher}
      <button
        aria-label={action}
        title={action}
        onClick={() => {
          localStorage.setItem("theme", dark ? "light" : "dark");
          setDark(!dark);
        }}
      >
        {dark ? <Sun size={18} /> : <Moon size={18} />}
      </button>
    </div>
  );
  const controls = (
    <>
      <bdi className="username">{p?.name}</bdi>
      {preferences}
      <button
        className="logout"
        aria-label={t("account.logout")}
        onClick={async () => {
          try {
            await post("logout");
            enter(null);
            change(language);
            setFail(false);
          } catch {
            setFail(true);
          }
        }}
      >
        <LogOut size={17} />
        <span>{t("account.logout")}</span>
      </button>
    </>
  );
  return (
    <Theme.Provider value={dark}>
      <Locale.Provider value={language}>
        {fail && (
          <p role="alert" className="bad">
            {t("account.failed")}
          </p>
        )}
        {offline ? (
          <main className="offline">
            <article>
              <section>
                <b>Chita Trade</b>
                {preferences}
              </section>
              <h1>{t("offline.title")}</h1>
              <p>{t("offline.message")}</p>
              <button className="primary" onClick={() => location.reload()}>
                {t("offline.retry")}
              </button>
            </article>
            {offlineGuide}
          </main>
        ) : p === undefined ? (
          <main>
            <Skeleton label={t("app.loading")} kind="page" />
          </main>
        ) : p ? (
          children(
            p,
            controls,
            <label>
              {t("account.language")}
              {switcher}
            </label>,
            enter,
          )
        ) : (
          <Access language={language} preferences={preferences} enter={enter} />
        )}
      </Locale.Provider>
    </Theme.Provider>
  );
}
export function Telegram({ d }: { d: Dashboard }) {
  const { t, errorText } = useCopy();
  const [url, set] = useState(""),
    [status, msg] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    set("");
    msg("");
  }, [d.chatSuffix]);
  async function perform(action: string) {
    wait(true);
    msg("");
    try {
      const result = await post(action);
      set(result.url ?? "");
      if (action === "test") msg("ok");
    } catch (e) {
      msg((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      <h3>{t("account.telegramAlerts")}</h3>
      {d.chatSuffix ? (
        <>
          <p>
            {t("account.privateChatEndingIn")}{" "}
            <bdi dir="ltr">{d.chatSuffix}</bdi>
          </p>
          <button
            type="button"
            className="selected"
            disabled={busy || !d.telegram}
            onClick={() => perform("test")}
          >
            {t("account.testTelegram")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => perform("unlink")}
          >
            {t("account.disconnect")}
          </button>
        </>
      ) : !d.bot ? (
        <p>{t("account.theServerNeedsTELEGRAMTOKENIn")}</p>
      ) : (
        <>
          <p>{t("account.openYourPersonalLinkAndTap")}</p>
          <button
            type="button"
            disabled={busy}
            className="selected"
            onClick={() => perform("link")}
          >
            {url ? t("account.renewLink") : t("account.connectTelegram")}
          </button>
          {url && (
            <>
              <a
                className="openbot"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("account.openTelegram")}
              </a>
              <button type="button" onClick={() => perform("unlink")}>
                {t("account.cancel")}
              </button>
            </>
          )}
        </>
      )}
      {status && (
        <p role="status">
          {status === "ok"
            ? t("account.telegramAcceptedYourMessage")
            : errorText(status)}
        </p>
      )}
    </div>
  );
}
