import { randomBytes, createHash, timingSafeEqual, scrypt } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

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
  digest(cookie.match(/(?:^|;\s*)sentinel=([\w-]{43})(?:;|$)/)?.[1] ?? "");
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
export function accounts(db: DatabaseSync) {
  db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT, username TEXT UNIQUE, salt TEXT, hash BLOB, language TEXT, chat TEXT UNIQUE, link TEXT UNIQUE, until INTEGER, state TEXT);
 CREATE TABLE IF NOT EXISTS help_seen(uid INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY, uid INTEGER REFERENCES users(id), expires INTEGER);`);
  const session = db.prepare(
    "SELECT uid FROM sessions WHERE key=? AND expires>?",
  );
  const hashes = db.prepare("SELECT id,salt,hash FROM users WHERE username=?");
  const user = db.prepare(
    "SELECT id,name,username,language FROM users WHERE id=?",
  );
  const chat = db.prepare("SELECT chat FROM users WHERE id=?");
  const seen = db.prepare("SELECT 1 FROM help_seen WHERE uid=?");
  const mark = db.prepare("INSERT OR IGNORE INTO help_seen(uid) VALUES(?)");
  return {
    needsHelp: (uid: number) => !seen.get(uid),
    dismissHelp: (uid: number) => mark.run(uid),
    profile: (id: number) => user.get(id) as Profile,
    chat: (id: number) => chat.get(id)?.chat as string | undefined,
    verify: (key: string) =>
      session.get(key, Date.now())?.uid as number | undefined,
    revoke: (key: string) =>
      db.prepare("DELETE FROM sessions WHERE key=?").run(key),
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
      const row = hashes.get(username);
      const salt = signup || !row ? secret() : String(row.salt);
      const key = await derive(password, salt);
      if (!signup && (!row || !timingSafeEqual(row.hash as Uint8Array, key)))
        return;
      const token = secret();
      db.exec("BEGIN IMMEDIATE");
      try {
        let uid: number;
        if (signup) {
          const result = db
            .prepare(
              "INSERT OR IGNORE INTO users(name,username,salt,hash,language) VALUES(?,?,?,?,?)",
            )
            .run(name, username, salt, key, language);
          if (!result.changes) {
            db.exec("ROLLBACK");
            return;
          }
          uid = Number(result.lastInsertRowid);
        } else {
          uid = Number(row!.id);
        }
        db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
        db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
          digest(token),
          uid,
          Date.now() + 604800000,
        );
        db.exec("COMMIT");
        return { uid, token };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    issue(id: number) {
      const code = secret();
      db.prepare(
        "UPDATE users SET link=?,until=? WHERE id=? AND chat IS NULL",
      ).run(digest(code), Date.now() + 300000, id);
      return code;
    },
    disconnect(id: number) {
      db.prepare(
        "UPDATE users SET chat=NULL,link=NULL,until=NULL WHERE id=?",
      ).run(id);
    },
    bind(message: any) {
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
      return db
        .prepare(
          "UPDATE OR IGNORE users SET chat=?,link=NULL,until=NULL WHERE link=? AND until>? AND chat IS NULL RETURNING id",
        )
        .get(String(id), digest(code), Date.now())?.id as number | undefined;
    },
  };
}
