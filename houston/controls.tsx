import { useState, type FormEvent } from "react";
import { Play, RotateCw, Square } from "lucide-react";
import type { Command } from "../src/houston/control";
import { request } from "./access";

const labels = { stop: "Stop", restart: "Restart", resume: "Resume" };
type Action = Command["action"];

export function Controls({
  service,
  started,
  stopped,
}: Omit<Command, "action"> & { stopped: boolean }) {
  const [action, choose] = useState<Action>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [done, complete] = useState(false);
  const production = service === "production";
  const verify = production && action !== "resume";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !action) return;
    const form = event.currentTarget;
    const code = new FormData(form).get("code");
    form.reset();
    wait(true);
    fail("");
    try {
      await request("control", {
        service,
        action,
        started,
        ...(verify ? { code } : {}),
      });
      complete(true);
      window.dispatchEvent(new Event("houston-refresh"));
    } catch (e) {
      fail(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Request interrupted. Check the status before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  if (done)
    return (
      <p role="status">
        {labels[action!]} completed. Waiting for the next container reading…
      </p>
    );
  if (!action)
    return (
      <div className="operations">
        {stopped ? (
          <button className="primary" onClick={() => choose("resume")}>
            <Play size={15} />
            Resume
          </button>
        ) : (
          <>
            <button className="danger" onClick={() => choose("stop")}>
              <Square size={14} />
              Stop
            </button>
            <button onClick={() => choose("restart")}>
              <RotateCw size={15} />
              Restart
            </button>
          </>
        )}
      </div>
    );
  return (
    <form className="confirm-action" onSubmit={submit}>
      <strong>
        {labels[action]} {production ? "Production" : "Staging"}?
      </strong>
      <p>
        {action === "resume"
          ? "Start the existing container with its current configuration."
          : action === "restart"
            ? "The app will go offline briefly while the container restarts."
            : "This shuts down the app and frees its resources until you resume it or deploy a new release."}
        {verify &&
          " All live users, market monitoring and customer alerts will be interrupted."}
      </p>
      {verify && (
        <label>
          New authenticator code
          <input
            name="code"
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            pattern="[0-9]{6}"
            required
            disabled={busy}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="operations">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            choose(undefined);
            fail("");
          }}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className={action === "resume" ? "primary" : "danger"}
        >
          {busy ? "Working…" : "Confirm " + action}
        </button>
      </div>
    </form>
  );
}
