import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import { Radar, LogOut } from "lucide-react";
import type { Profile, Language } from "../src/accounts";
import type { Dashboard } from "../src/model";
import { direction, stages } from "../src/locale";
import type { Side } from "../src/model";
import type { Stage } from "../src/engine";
import "@fontsource-variable/vazirmatn";
const errors: Record<string, [string, string]> = {
  signup: [
    "Choose a different username or check the field limits.",
    "نام کاربری تکراری است یا یکی از فیلدها معتبر نیست.",
  ],
  login: [
    "Incorrect username or password.",
    "نام کاربری یا رمز عبور اشتباه است.",
  ],
  expired: ["Please sign in again.", "دوباره وارد شوید."],
  slow: [
    "Too many attempts. Try again in a minute.",
    "تعداد درخواست‌ها زیاد است. یک دقیقه دیگر تلاش کنید.",
  ],
  closed: ["Registration is closed.", "ثبت‌نام بسته است."],
  waiting: [
    "Wait for market data or the current test to finish.",
    "منتظر دریافت داده‌های بازار یا پایان آزمون فعلی بمانید.",
  ],
  noHistory: [
    "Insufficient continuous history. Try a shorter period.",
    "دادهٔ پیوسته کافی نیست. بازهٔ کوتاه‌تری را امتحان کنید.",
  ],
  invalidSettings: [
    "Check the fields. Support must be below resistance. Liquidation must be above short entry or below long entry.",
    "فیلدها را بررسی کنید. حمایت باید پایین‌تر از مقاومت باشد. قیمت لیکویید شورت بالاتر و قیمت لیکویید لانگ پایین‌تر از قیمت ورود است.",
  ],
  invalidTest: [
    "Check the test parameters.",
    "پارامترهای بک‌تست را بررسی کنید.",
  ],
  botUnavailable: [
    "Bot unavailable. Check the server token and retry.",
    "ربات در دسترس نیست. توکن سرور را بررسی و دوباره تلاش کنید.",
  ],
  sendFailed: [
    "Delivery failed. Check bot access and network.",
    "ارسال ناموفق بود. دسترسی ربات و شبکه را بررسی کنید.",
  ],
};
const Locale = createContext<Language>("en");
export function useCopy() {
  const lang = useContext(Locale),
    fa = lang === "fa",
    t = (en: string, ir: string) => (fa ? ir : en);
  return {
    lang,
    fa,
    t,
    sideText: (s: Side) => (fa ? direction(s) : s),
    stageText: (s: Stage) => (fa ? stages[s] : s),
    errorText: (code: string) =>
      errors[code]?.[fa ? 1 : 0] ??
      t(
        "Request failed. Please retry.",
        "درخواست ناموفق بود. دوباره تلاش کنید.",
      ),
    stamp: (time: number) =>
      new Date(time * 1000).toLocaleString(fa ? "fa-IR" : "en-GB", {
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
    headers: { "Content-Type": "application/json", "x-sentinel": "local" },
    body: JSON.stringify(body),
  });
  if (res.status === 401) window.dispatchEvent(new Event("expired"));
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
function Access({
  language,
  change,
  enter,
}: {
  language: Language;
  change: (l: Language) => void;
  enter: (p: Profile) => void;
}) {
  const { t, fa, errorText } = useCopy();
  const [signup, flip] = useState(false),
    [busy, wait] = useState(false),
    [err, set] = useState("");
  return (
    <main className="access">
      <article>
        <section>
          <b>
            <Radar /> Trade Sentinel
          </b>
          <button
            lang={fa ? "en" : "fa"}
            onClick={() => change(fa ? "en" : "fa")}
          >
            {fa ? "English" : "فارسی"}
          </button>
        </section>
        <h1>
          {signup
            ? t("Create account", "ساخت حساب کاربری")
            : t("Sign in", "ورود به حساب")}
        </h1>
        <p>
          {t(
            "Your ETH/USDT monitor, strategy and alerts.",
            "پایش بازار اتریوم به تتر، استراتژی و هشدارهای شخصی شما",
          )}
        </p>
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
              {t("Name", "نام")}
              <input name="name" autoComplete="name" maxLength={64} required />
            </label>
          )}
          <label>
            {t("Username", "نام کاربری")}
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
            <small>
              {t(
                "English letters, numbers, dot, underscore or hyphen.",
                "حروف انگلیسی، عدد، نقطه، زیرخط یا خط تیره",
              )}
            </small>
          )}
          <label>
            {t("Password", "رمز عبور")}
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
            {signup ? t("Create account", "ثبت‌نام") : t("Sign in", "ورود")}
          </button>
        </form>
        <button
          onClick={() => {
            flip(!signup);
            set("");
          }}
        >
          {signup
            ? t("Already registered? Sign in", "حساب دارید؟ وارد شوید")
            : t("New here? Create account", "حساب ندارید؟ ثبت‌نام کنید")}
        </button>
      </article>
    </main>
  );
}
export function Account({
  children,
}: {
  children: (
    profile: Profile,
    controls: ReactNode,
    language: ReactNode,
    update: (p: Profile) => void,
  ) => ReactNode;
}) {
  const [p, enter] = useState<Profile | null>(),
    [guest, change] = useState<Language>("en"),
    [fail, setFail] = useState(false);
  const language = p?.language ?? guest,
    fa = language === "fa";
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = fa ? "rtl" : "ltr";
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
      .catch(() => enter(null));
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
      aria-label={fa ? "زبان" : "Language"}
      value={language}
      onChange={(e) => update(e.target.value as Language)}
    >
      <option value="en">English</option>
      <option value="fa">فارسی</option>
    </select>
  );
  const controls = (
    <>
      <bdi className="username">{p?.name}</bdi>
      {switcher}
      <button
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
        <LogOut size={15} />
        {fa ? "خروج" : "Log out"}
      </button>
    </>
  );
  return (
    <Locale.Provider value={language}>
      {fail && (
        <p role="alert" className="bad">
          {fa
            ? "ارتباط با سرور برقرار نشد. دوباره تلاش کنید."
            : "Server request failed. Retry."}
        </p>
      )}
      {p === undefined ? null : p ? (
        children(
          p,
          controls,
          <label>
            {fa ? "زبان حساب کاربری" : "Account language"}
            {switcher}
          </label>,
          enter,
        )
      ) : (
        <Access language={language} change={change} enter={enter} />
      )}
    </Locale.Provider>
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
      <h3>{t("Telegram alerts", "هشدارهای تلگرام")}</h3>
      {d.chatSuffix ? (
        <>
          <p>
            {t("Private chat ending in", "چهار رقم آخر شناسهٔ چت خصوصی")}{" "}
            <bdi>{d.chatSuffix}</bdi>
          </p>
          <button
            type="button"
            className="selected"
            disabled={busy || !d.telegram}
            onClick={() => perform("test")}
          >
            {t("Test Telegram", "ارسال پیام آزمایشی")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => perform("unlink")}
          >
            {t("Disconnect", "قطع اتصال")}
          </button>
        </>
      ) : !d.bot ? (
        <p>
          {t(
            "The server needs TELEGRAM_TOKEN in .env.",
            "توکن ربات را در فایل .env سرور تنظیم کنید.",
          )}
        </p>
      ) : (
        <>
          <p>
            {t(
              "Open your personal link and tap Start in the private chat. The link expires in five minutes. Do not share it. Each chat can belong to one account.",
              "لینک اختصاصی خود را باز کنید و در گفت‌وگوی خصوصی با ربات روی Start بزنید. لینک پنج دقیقه اعتبار دارد. آن را برای کسی نفرستید. هر چت فقط به یک حساب وصل می‌شود.",
            )}
          </p>
          <button
            type="button"
            disabled={busy}
            className="selected"
            onClick={() => perform("link")}
          >
            {url
              ? t("Renew link", "دریافت لینک جدید")
              : t("Connect Telegram", "اتصال به تلگرام")}
          </button>
          {url && (
            <>
              <a
                className="openbot"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("Open Telegram ↗", "باز کردن تلگرام ↗")}
              </a>
              <button type="button" onClick={() => perform("unlink")}>
                {t("Cancel", "لغو")}
              </button>
            </>
          )}
        </>
      )}
      {status && (
        <p role="status">
          {status === "ok"
            ? t("Telegram accepted your message.", "تلگرام پیام را دریافت کرد.")
            : errorText(status)}
        </p>
      )}
    </div>
  );
}
