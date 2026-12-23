import password from "@inquirer/password";
import { adminAccess, authenticator } from "./auth.ts";
import { Database } from "../database.ts";
const [action, username] = process.argv.slice(2);
if (
  !process.stdin.isTTY ||
  !process.stdout.isTTY ||
  !["setup", "reset"].includes(action) ||
  !username
)
  throw Error(
    "Use an interactive terminal: node src/houston/admin.ts setup|reset USERNAME",
  );
const db = new Database(process.env.HOUSTON_DATABASE_URL);
try {
  await db.initialize([
    "houston/001.sql",
    "houston/002.sql",
    "houston/003.sql",
  ]);
  const admin = adminAccess(db, process.env.HOUSTON_KEY ?? "");
  const pass = await password({
    message: "Houston password (14–256 characters)",
  });
  if (pass !== (await password({ message: "Repeat password" })))
    throw Error("Passwords differ");
  const otp = authenticator(username);
  console.log(
    "Add this manual key in your authenticator app (time based, SHA1, six digits):",
    otp.secret.base32,
  );
  const codes = await admin.provision(
    username,
    pass,
    otp.secret.base32,
    await password({ message: "Authenticator code" }),
    action === "reset",
  );
  console.log(
    "Store these one-time recovery codes offline. They will not be shown again.\n" +
      codes.join("\n"),
  );
} finally {
  await db.close();
}
