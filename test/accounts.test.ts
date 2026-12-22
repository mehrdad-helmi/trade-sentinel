import { testDatabase } from "./database.ts";
import { expect, it } from "vitest";
import { accounts, sessionKey } from "../src/accounts";
import { telegramBot } from "../src/telegram";
import { description, localize } from "../src/locale";
import { defaults, levels } from "../src/model";

const profile = {
  name: "رضا محمدی",
  username: "Sample_User",
  language: "fa",
  password: "x",
};
async function setup() {
  const db = await testDatabase();
  const users = accounts(db);
  return { db, users };
}
it("accepts a simple password, normalizes usernames, and revokes just the device session", async () => {
  const { users, db } = await setup();
  const a = (await users.authenticate(profile, true))!;
  expect(await users.profile(a.uid)).toEqual({
    id: a.uid,
    name: profile.name,
    username: "sample_user",
    language: "fa",
  });
  expect(
    await users.authenticate({ ...profile, username: "sample_user" }, true),
  ).toBeUndefined();
  expect(
    await users.authenticate({ ...profile, password: "wrong" }, false),
  ).toBeUndefined();
  const b = (await users.authenticate(
    { ...profile, username: "SAMPLE_USER" },
    false,
  ))!;
  const key = sessionKey("other=1; chita=" + a.token);
  expect(await users.verify(key)).toBe(a.uid);
  await users.revoke(key);
  expect(await users.verify(key)).toBeUndefined();
  expect(await users.verify(sessionKey("chita=" + b.token))).toBe(b.uid);
  await db.query("UPDATE sessions SET expires=0");
  expect(await users.verify(sessionKey("chita=" + b.token))).toBeUndefined();
});
it("rolls back signup if session creation fails", async () => {
  const { users, db } = await setup();
  await db.query(
    "ALTER TABLE sessions ADD CONSTRAINT reject_session CHECK (false)",
  );
  await expect(users.authenticate(profile, true)).rejects.toThrow(
    "reject_session",
  );
  expect(await db.one("SELECT id FROM users")).toBeUndefined();
});
it("rejects invalid names, empty passwords and oversized fields", async () => {
  const { users, db } = await setup();
  for (const invalid of [
    { name: "<tag>" },
    { name: " " },
    { username: "with space" },
    { username: "a".repeat(33) },
    { password: "" },
    { password: "a".repeat(129) },
    { language: "bad" },
  ])
    expect(
      await users.authenticate({ ...profile, ...invalid }, true),
    ).toBeUndefined();
});
it("only binds a private chat via a fresh, unique, single-use token", async () => {
  const { users, db } = await setup();
  await db.query("INSERT INTO users(id) VALUES(1),(2)");
  const message = (code: string, id = 10) => ({
    chat: { id, type: "private" },
    from: { id },
    text: "/start " + code,
  });
  const stale = await users.issue(1),
    fresh = await users.issue(1);
  expect(await users.bind(message(stale))).toBeUndefined();
  expect(
    await users.bind({ ...message(fresh), chat: { id: 10, type: "group" } }),
  ).toBeUndefined();
  expect(await users.bind(message(fresh))).toBe(1);
  expect(await users.bind(message(fresh, 20))).toBeUndefined();
  expect(await users.bind(message(await users.issue(2)))).toBeUndefined();
  expect(await users.chat(1)).toBe("10");
  expect(await users.chat(2)).toBeNull();
  const other = await users.issue(2);
  await db.query("UPDATE users SET until=0");
  expect(await users.bind(message(other, 20))).toBeUndefined();
  await users.disconnect(1);
  expect(await users.bind(message(await users.issue(2)))).toBe(2);
});
it("does not deliver queued messages after unlink", async () => {
  const { users, db } = await setup();
  await db.query("INSERT INTO users(id,chat) VALUES(1,'555')");
  const bot = telegramBot("fake", users, () => {});
  const pending = bot.send(1, "test");
  await bot.unlink(1);
  expect(await pending).toBe(false);
});
it("renders historical alerts in the selected language and scales triggers with ETH", () => {
  const settings = defaults(3000);
  expect(settings.prices).toEqual([]);
  expect(settings.position).toBeNull();
  expect(levels(settings, "Long").trigger).toBe(3010);
  expect(description("Short", "Retest", settings, "fa")).toContain(
    "سقف پایین‌تر",
  );
  const n = {
    time: 1,
    price: 2,
    title: "Long",
    body: "Breakout",
    fa: { title: "لانگ", body: "شکست" },
  };
  expect(localize(n, "fa").title).toBe("لانگ");
  expect(localize(n, "en").title).toBe("Long");
});

it("remembers a help choice across sessions and keeps it private to the account", async () => {
  const { users, db } = await setup();
  const a = (await users.authenticate(profile, true))!;
  const b = (await users.authenticate(
    { ...profile, username: "second", language: "en" },
    true,
  ))!;
  expect(await users.needsHelp(a.uid)).toBe(true);
  await users.dismissHelp(a.uid);
  await users.dismissHelp(a.uid);
  const restored = accounts(db);
  const login = (await restored.authenticate(
    { ...profile, language: "en" },
    false,
  ))!;
  expect((await restored.profile(login.uid)).language).toBe("fa");
  expect(await restored.needsHelp(login.uid)).toBe(false);
  expect(await restored.needsHelp(b.uid)).toBe(true);
});
