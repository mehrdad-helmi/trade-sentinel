import { randomBytes, createHash, timingSafeEqual, scrypt } from "node:crypto";
import type { Database } from "./database.ts";

import { isLanguage, type Language } from "./i18n.ts";
export type { Language } from "./i18n.ts";
export type Profile = {
  id: number;
  name: string;
  username: string;
  language: Language;
};
export const secret = () => randomBytes(32).toString("base64url");
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const sessionKey = (cookie = "") =>
  digest(cookie.match(/(?:^|;\s*)chita=([\w-]{43})(?:;|$)/)?.[1] ?? "");
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
export function accounts(db: Database) {
  return {
    needsHelp: async (uid: number) =>
      !(await db.one("SELECT 1 FROM help_seen WHERE uid=$1", uid)),
    dismissHelp: (uid: number) =>
      db.query("INSERT INTO help_seen VALUES($1) ON CONFLICT DO NOTHING", uid),
    profile: async (id: number) =>
      (await db.one<Profile>(
        "SELECT id,name,username,language FROM users WHERE id=$1",
        id,
      ))!,
    chat: async (id: number) =>
      (
        await db.one<{ chat: string | null }>(
          "SELECT chat FROM users WHERE id=$1",
          id,
        )
      )?.chat,
    verify: async (key: string) =>
      (
        await db.one<{ uid: number }>(
          "SELECT uid FROM sessions WHERE key=$1 AND expires>$2",
          key,
          Date.now(),
        )
      )?.uid,
    revoke: (key: string) => db.query("DELETE FROM sessions WHERE key=$1", key),
    async authenticate(input: any, signup: boolean) {
      const { password, language = "en" } = input ?? {};
      const username =
        typeof input?.username === "string"
          ? input.username.trim().toLowerCase()
          : "";
      const name = typeof input?.name === "string" ? input.name.trim() : "";
      if (
        !/^[a-z0-9._-]{1,32}$/.test(username) ||
        typeof password !== "string" ||
        !password.trim() ||
        password.length > 128 ||
        /[\u0000-\u001f\u007f]/.test(password) ||
        (signup &&
          (!/^[\p{L}\p{M}\p{N} ._'’\u200c-]{1,64}$/u.test(name) ||
            !isLanguage(language)))
      )
        return;
      const row = await db.one(
        "SELECT id,salt,hash FROM users WHERE username=$1",
        username,
      );
      const salt = signup || !row ? secret() : String(row.salt);
      const key = await derive(password, salt);
      if (!signup && (!row || !timingSafeEqual(row.hash as Uint8Array, key)))
        return;
      const token = secret();
      return db.transaction(async () => {
        const uid: number | undefined = signup
          ? (
              await db.one(
                "INSERT INTO users(name,username,salt,hash,language) VALUES($1,$2,$3,$4,$5) ON CONFLICT(username) DO NOTHING RETURNING id",
                name,
                username,
                salt,
                key,
                language,
              )
            )?.id
          : row!.id;
        if (!uid) return;
        await db.query("DELETE FROM sessions WHERE expires<=$1", Date.now());
        await db.query(
          "INSERT INTO sessions VALUES($1,$2,$3)",
          digest(token),
          uid,
          Date.now() + 604800000,
        );
        await db.query(
          "INSERT INTO user_markets(uid,symbol) VALUES($1,'ETHUSDT') ON CONFLICT DO NOTHING",
          uid,
        );
        return { uid, token };
      });
    },
    async issue(id: number) {
      const code = secret();
      await db.query(
        "UPDATE users SET link=$1,until=$2 WHERE id=$3 AND chat IS NULL",
        digest(code),
        Date.now() + 300000,
        id,
      );
      return code;
    },
    async disconnect(id: number) {
      await db.query(
        "UPDATE users SET chat=NULL,link=NULL,until=NULL WHERE id=$1",
        id,
      );
    },
    async bind(message: any) {
      const code =
        typeof message?.text === "string" &&
        message.text.match(/^\/start ([\w-]{43})$/)?.[1];
      const id = message?.chat?.id;
      if (
        !code ||
        message.chat.type !== "private" ||
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        message.from?.id !== id ||
        message.from.is_bot
      )
        return;
      try {
        return (
          await db.one<{ id: number }>(
            "UPDATE users SET chat=$1,link=NULL,until=NULL WHERE link=$2 AND until>$3 AND chat IS NULL RETURNING id",
            String(id),
            digest(code),
            Date.now(),
          )
        )?.id;
      } catch (e) {
        if ((e as { code?: string }).code !== "23505") throw e;
      }
    },
  };
}
