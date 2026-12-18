import { DatabaseSync } from "node:sqlite";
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
function setup() {
  const db = new DatabaseSync(":memory:");
  const users = accounts(db);
  return { db, users };
}
it("accepts a simple password, normalizes usernames, and revokes just the device session", async () => {
  const { users, db } = setup();
  const a = (await users.authenticate(profile, true))!;
  expect(users.profile(a.uid)).toEqual({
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
  const key = sessionKey("other=1; sentinel=" + a.token);
  expect(users.verify(key)).toBe(a.uid);
  users.revoke(key);
  expect(users.verify(key)).toBeUndefined();
  expect(users.verify(sessionKey("sentinel=" + b.token))).toBe(b.uid);
  db.prepare("UPDATE sessions SET expires=0").run();
  expect(users.verify(sessionKey("sentinel=" + b.token))).toBeUndefined();
  db.close();
});
it("rolls back signup if session creation fails", async () => {
  const { users, db } = setup();
  db.exec(
    "CREATE TRIGGER broken BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'no session'); END",
  );
  await expect(users.authenticate(profile, true)).rejects.toThrow("no session");
  expect(db.prepare("SELECT id FROM users").get()).toBeUndefined();
  db.close();
});
it("rejects invalid names, empty passwords and oversized fields", async () => {
  const { users, db } = setup();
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
  db.close();
});
it("only binds a private chat via a fresh, unique, single-use token", () => {
  const { users, db } = setup();
  db.exec("INSERT INTO users(id) VALUES(1),(2)");
  const message = (code: string, id = 10) => ({
    chat: { id, type: "private" },
    from: { id },
    text: "/start " + code,
  });
  const stale = users.issue(1),
    fresh = users.issue(1);
  expect(users.bind(message(stale))).toBeUndefined();
  expect(
    users.bind({ ...message(fresh), chat: { id: 10, type: "group" } }),
  ).toBeUndefined();
  expect(users.bind(message(fresh))).toBe(1);
  expect(users.bind(message(fresh, 20))).toBeUndefined();
  expect(users.bind(message(users.issue(2)))).toBeUndefined();
  expect(users.chat(1)).toBe("10");
  expect(users.chat(2)).toBeNull();
  const other = users.issue(2);
  db.exec("UPDATE users SET until=0");
  expect(users.bind(message(other, 20))).toBeUndefined();
  users.disconnect(1);
  expect(users.bind(message(users.issue(2)))).toBe(2);
  db.close();
});
it("does not deliver queued messages after unlink", async () => {
  const { users, db } = setup();
  db.exec("INSERT INTO users(id,chat) VALUES(1,'555')");
  const bot = telegramBot("fake", users, () => {});
  const pending = bot.send(1, "test");
  bot.unlink(1);
  expect(await pending).toBe(false);
  db.close();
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
  const { users, db } = setup();
  const a = (await users.authenticate(profile, true))!;
  const b = (await users.authenticate(
    { ...profile, username: "second", language: "en" },
    true,
  ))!;
  expect(users.needsHelp(a.uid)).toBe(true);
  users.dismissHelp(a.uid);
  users.dismissHelp(a.uid);
  const restored = accounts(db);
  const login = (await restored.authenticate(
    { ...profile, language: "en" },
    false,
  ))!;
  expect(restored.profile(login.uid).language).toBe("fa");
  expect(restored.needsHelp(login.uid)).toBe(false);
  expect(restored.needsHelp(b.uid)).toBe(true);
  db.close();
});
