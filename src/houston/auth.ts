import {
  randomBytes,
  createHash,
  timingSafeEqual,
  scrypt,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { TOTP, Secret } from "otpauth";
import type { Database } from "../database.ts";

export const token = () => randomBytes(32).toString("base64url");
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export function sameSecret(a: string, b: string) {
  return timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
}
async function derive(password: string, salt: string) {
  return new Promise<string>((resolve, reject) =>
    scrypt(
      password,
      salt,
      32,
      { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 },
      (e, b) => (e ? reject(e) : resolve(b.toString("hex"))),
    ),
  );
}
export function authenticator(username: string, seed?: string) {
  return new TOTP({
    issuer: "Houston",
    label: username,
    secret: seed ? Secret.fromBase32(seed) : new Secret({ size: 20 }),
  });
}
function step(username: string, seed: string, code: string, at: number) {
  if (!/^\d{6}$/.test(code)) return null;
  const delta = authenticator(username, seed).validate({
    token: code,
    window: 1,
    timestamp: at,
  });
  return delta === null ? null : Math.floor(at / 30000) + delta;
}
export function adminAccess(db: Database, key: string) {
  if (!/^[a-f0-9]{64}$/i.test(key))
    throw Error("Provide a 32-byte HOUSTON_KEY in hex");
  const material = Buffer.from(key, "hex");
  function seal(seed: string) {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", material, iv);
    return Buffer.concat([
      iv,
      cipher.update(seed),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString("base64");
  }
  function open(value: string) {
    const bytes = Buffer.from(value, "base64");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      material,
      bytes.subarray(0, 12),
    );
    decipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([
      decipher.update(bytes.subarray(12, -16)),
      decipher.final(),
    ]).toString();
  }
  async function rotate() {
    await db.query("DELETE FROM sessions");
    await db.query("DELETE FROM enrollment");
    await db.query("DELETE FROM recovery_codes");
    const codes = Array.from({ length: 10 }, () =>
      randomBytes(16).toString("hex"),
    );
    await db.query(
      "INSERT INTO recovery_codes SELECT unnest($1::text[])",
      codes.map(digest),
    );
    return codes;
  }
  async function credentials(username: string, password: string) {
    const user = await db.one<{
      username: string;
      password_hash: string;
      seed: string;
    }>("SELECT * FROM administrator");
    const [salt, hash] = user?.password_hash.split(".") ?? [token(), token()];
    const check = await derive(password, salt);
    return user && sameSecret(hash, check) && user.username === username
      ? user
      : null;
  }
  async function consumeCode(
    user: { username: string; seed: string },
    code: string,
  ) {
    const n = step(user.username, open(user.seed), code, Date.now());
    if (n === null) return false;
    return !!(
      await db.query(
        "UPDATE administrator SET last_step=$1 WHERE last_step<$1 AND seed=$2",
        n,
        user.seed,
      )
    ).rowCount;
  }
  return {
    async confirmAction(code: string) {
      const user = await db.one<{ username: string; seed: string }>(
        "SELECT username,seed FROM administrator",
      );
      return !!user && consumeCode(user, code);
    },
    async provision(
      username: string,
      password: string,
      seed: string,
      code: string,
      reset = false,
    ) {
      if (
        !/^[a-zA-Z0-9._-]{3,48}$/.test(username) ||
        password.length < 14 ||
        password.length > 256
      )
        throw Error(
          "Use 3–48 username characters and a 14–256 character password",
        );
      const last = step(username, seed, code, Date.now());
      if (last === null) throw Error("Invalid authenticator code");
      const salt = token(),
        hash = salt + "." + (await derive(password, salt));
      return db.transaction(async () => {
        const result = await db.query(
          reset
            ? "UPDATE administrator SET username=$1,password_hash=$2,seed=$3,last_step=$4"
            : "INSERT INTO administrator(username,password_hash,seed,last_step) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
          username,
          hash,
          seal(seed),
          last,
        );
        if (!result.rowCount)
          throw Error(
            reset ? "Administrator missing" : "Administrator already exists",
          );
        return rotate();
      });
    },
    async login(username: string, password: string, code: string) {
      const user = await credentials(username, password);
      if (!user) return;
      return db.transaction(async () => {
        if (!(await consumeCode(user, code))) return;
        const value = token();
        await db.query("DELETE FROM sessions WHERE expires<=now()");
        await db.query(
          "INSERT INTO sessions VALUES($1,now()+interval '8 hours')",
          digest(value),
        );
        return value;
      });
    },
    async begin(username: string, password: string, code: string) {
      const user = await credentials(username, password);
      if (!user) return;
      return db.transaction(async () => {
        if (
          !(await db.one(
            "SELECT singleton FROM administrator WHERE seed=$1 FOR UPDATE",
            user.seed,
          ))
        )
          return;
        if (
          !(
            await db.query(
              "DELETE FROM recovery_codes WHERE digest=$1",
              digest(code),
            )
          ).rowCount
        )
          return;
        const otp = authenticator(username),
          ticket = token();
        await db.query("DELETE FROM enrollment");
        await db.query(
          "INSERT INTO enrollment VALUES($1,$2,now()+interval '10 minutes')",
          digest(ticket),
          seal(otp.secret.base32),
        );
        return { ticket, seed: otp.secret.base32 };
      });
    },
    async finish(ticket: string, code: string) {
      return db.transaction(async () => {
        const admin = await db.one<{ username: string }>(
          "SELECT username FROM administrator FOR UPDATE",
        );
        const pending = await db.one<{ seed: string }>(
          "SELECT seed FROM enrollment WHERE digest=$1 AND expires>now()",
          digest(ticket),
        );
        if (!pending || !admin) return;
        const n = step(admin.username, open(pending.seed), code, Date.now());
        if (n === null) return;
        await db.query(
          "UPDATE administrator SET seed=$1,last_step=$2",
          pending.seed,
          n,
        );
        return rotate();
      });
    },
    valid: async (value: string) =>
      !!value &&
      !!(await db.one(
        "SELECT 1 FROM sessions WHERE digest=$1 AND expires>now()",
        digest(value),
      )),
    logout: async (value: string) =>
      db.query("DELETE FROM sessions WHERE digest=$1", digest(value)),
  };
}
