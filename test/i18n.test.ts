import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { languages, i18n, isLanguage, type Message } from "../src/i18n";
import { helpTable } from "../web/helpTable";
import { changes } from "../src/alerts";
import { defaults } from "../src/model";

it("provides matching translations and placeholders for every message", () => {
  const keys = Object.keys(languages.en.messages) as Message[];
  const params = (s: string) => s.match(/\{\w+\}/g)?.sort() ?? [];
  for (const { messages } of Object.values(languages)) {
    expect(Object.keys(messages).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect(messages[key].trim(), key).not.toBe("");
      expect(params(messages[key]), key).toEqual(
        params(languages.en.messages[key]),
      );
    }
  }
  expect(isLanguage("constructor")).toBe(false);
  expect(i18n("fa").dir).toBe("rtl");
  expect(i18n("en").errorText("missing")).toBe(
    i18n("en").t("account.requestFailedPleaseRetry"),
  );
  expect(
    changes({ ...defaults(2000), prices: [2010] }, 2020, 2000, false, "fa"),
  ).toEqual(["عبور صعودی از 2010"]);
});
it("ships the same number of populated Markdown chapters per language", () => {
  const chapters = Object.keys(languages).map((lang) =>
    readFileSync(
      new URL("../web/help/" + lang + ".md", import.meta.url),
      "utf8",
    )
      .split(/^## /m)
      .slice(1),
  );
  for (const topics of chapters) {
    expect(topics.length).toBeGreaterThanOrEqual(9);
    expect(topics.length).toBe(chapters[0].length);
    for (const topic of topics) expect(topic.trim()).toMatch(/^.+\r?\n\r?\n.+/);
  }
});

it("renders all three settings tables in both guides with matching ranges", () => {
  for (const lang of Object.keys(languages)) {
    const md = readFileSync(
      new URL("../web/help/" + lang + ".md", import.meta.url),
      "utf8",
    ).replaceAll("\r", "");
    const settings = md
      .split(/^## /m)
      .find((c) =>
        c.includes(lang === "fa" ? "راهنمای تنظیمات" : "Settings explained"),
      )!;
    const tables = settings
      .split(/\n{2,}/)
      .filter((block) => block.startsWith("|"))
      .map(helpTable);
    expect(tables.map((t) => t?.rows.length)).toEqual([5, 5, 6]);
    for (const table of tables) {
      expect(table?.headers.length).toBe(2);
      expect(table?.rows.flat().every(Boolean)).toBe(true);
    }
  }
  expect(helpTable("| X | Y |\n| --- | --- |\n| missing |")).toBeUndefined();
});
