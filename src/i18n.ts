import { pair, initialPair } from "./pairs.ts";
import en from "./locales/en.ts";
import fa from "./locales/fa.ts";

export const languages = {
  en: { name: "English", dir: "ltr", locale: "en-GB", messages: en },
  fa: { name: "فارسی", dir: "rtl", locale: "fa-IR", messages: fa },
} as const;
export type Language = keyof typeof languages;
export type Message = keyof typeof en;
export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(languages, value);
}
export function i18n(lang: Language, symbol = initialPair) {
  const units = pair(symbol);
  const { messages, dir, locale } = languages[lang];
  const t = (key: Message, params: Record<string, string | number> = {}) =>
    messages[key].replace(/\{(\w+)\}/g, (token, name) =>
      Object.hasOwn(params, name)
        ? String(params[name])
        : name === "base"
          ? units.base
          : name === "quote"
            ? units.quote
            : token,
    );
  return {
    lang,
    dir,
    locale,
    t,
    errorText: (code: string) => {
      const key = "error." + code;
      return Object.hasOwn(messages, key)
        ? t(key as Message)
        : t("account.requestFailedPleaseRetry");
    },
  };
}
