import { useState, type FormEvent } from "react";
import { Activity, ArrowRight, ShieldCheck } from "lucide-react";
export async function request<T>(path: string, body?: object): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(path === "control" ? 58000 : 12000),
    ...(body
      ? {
          headers: { "content-type": "application/json", "x-houston": "1" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!response.ok) {
    if (response.status === 401 && !body)
      window.dispatchEvent(new Event("signed-out"));
    if (path === "control") {
      if (response.status === 401)
        window.dispatchEvent(new Event("signed-out"));
      if (response.status === 403)
        throw Error("Enter a fresh authenticator code. Each code works once.");
      if (response.status === 409)
        throw Error("Container changed or busy. Refresh and check its status.");
      if (response.status !== 429)
        throw Error(
          "Could not confirm the action. Check container status before retrying.",
        );
    }
    throw Error(
      response.status === 429
        ? "Too many attempts. Wait a minute before trying again."
        : response.status === 401
          ? "Sign-in details or code were not accepted."
          : "Houston is unavailable. Try again.",
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
export function Brand() {
  return (
    <strong className="brand">
      <Activity size={25} aria-hidden />
      Houston
    </strong>
  );
}
export function Login({ onLogin }: { onLogin: () => void }) {
  const [step, choose] = useState<"login" | "recover" | "confirm" | "saved">(
    "login",
  );
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [setup, set] = useState({
    seed: "",
    ticket: "",
    codes: [] as string[],
  });
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    wait(true);
    fail("");
    try {
      if (step === "login") {
        await request("login", fields);
        onLogin();
      } else if (step === "recover") {
        const data = await request<{ ticket: string; seed: string }>(
          "recover",
          fields,
        );
        set({ ...data, codes: [] });
        choose("confirm");
      } else {
        const data = await request<{ codes: string[] }>("confirm", {
          ticket: setup.ticket,
          code: fields.code,
        });
        set({ ...data, seed: "", ticket: "" });
        choose("saved");
      }
    } catch (err) {
      fail((err as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="entry">
      <section className="access">
        <Brand />
        <h1>
          {
            {
              login: "Administrator sign in",
              recover: "Recover access",
              confirm: "Connect your authenticator",
              saved: "Save your recovery codes",
            }[step]
          }
        </h1>
        {step === "confirm" && (
          <p>
            Add this time-based key to your authenticator and confirm a code
            within ten minutes.<code>{setup.seed}</code>
          </p>
        )}
        {step === "saved" ? (
          <>
            <p>
              Keep these codes offline. Each works once. Sign in with the next
              authenticator code.
            </p>
            <code>{setup.codes.join("\n")}</code>
          </>
        ) : (
          <form onSubmit={submit} key={step}>
            {step !== "confirm" && (
              <>
                <label>
                  Username
                  <input name="username" required autoComplete="username" />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    required
                    name="password"
                    autoComplete="current-password"
                  />
                </label>
              </>
            )}
            <label>
              {step === "recover"
                ? "One-time recovery code"
                : "Authenticator code"}
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode={step === "recover" ? "text" : "numeric"}
                pattern={step === "recover" ? "[a-f0-9]{32}" : "[0-9]{6}"}
                required
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy ? "Checking…" : step === "login" ? "Sign in" : "Continue"}
              <ArrowRight size={17} />
            </button>
          </form>
        )}
        <button
          className="link"
          disabled={busy}
          onClick={() => {
            choose(step === "login" ? "recover" : "login");
            fail("");
            set({ seed: "", ticket: "", codes: [] });
          }}
        >
          <ShieldCheck size={16} />
          {step === "login" ? "Use a recovery code" : "Return to sign in"}
        </button>
      </section>
    </div>
  );
}
