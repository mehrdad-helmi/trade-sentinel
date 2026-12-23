import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { Moon, Sun, LogOut, RefreshCw } from "lucide-react";
import { Login, Brand, request } from "./access";
import { Dashboard, pages, type Summary } from "./dashboard";
import "./style.css";

function Houston() {
  const [dark, theme] = useState(localStorage.getItem("theme") === "dark");
  const [account, auth] = useState(true),
    [route, navigate] = useState(location.hash),
    [data, set] = useState<Summary>();
  const [error, fail] = useState(false),
    [version, refresh] = useState(0);
  const [path, initial = ""] = route.slice(1).split("/");
  const page = pages.find((p) => p === path) ?? "Overview";
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    const route = () => navigate(location.hash);
    const clear = () => {
      auth(false);
      set(undefined);
      fail(false);
    };
    window.addEventListener("hashchange", route);
    window.addEventListener("signed-out", clear);
    return () => {
      window.removeEventListener("hashchange", route);
      window.removeEventListener("signed-out", clear);
    };
  }, []);
  useEffect(() => {
    if (!account) return;
    let active = true,
      busy = false;
    const update = async () => {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const result = await request<Summary>("overview");
        if (active) {
          set(result);
          fail(false);
        }
      } catch {
        if (active) fail(true);
      } finally {
        busy = false;
      }
    };
    void update();
    window.addEventListener("houston-refresh", update);
    const id = setInterval(update, 10000);
    document.addEventListener("visibilitychange", update);
    return () => {
      active = false;
      clearInterval(id);
      window.removeEventListener("houston-refresh", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [account, version]);
  if (!account)
    return (
      <Login
        onLogin={() => {
          fail(false);
          auth(true);
        }}
      />
    );
  const stale = error || !data?.sample || data.now - data.sample.at > 45000;
  return (
    <>
      <header>
        <nav>
          <Brand />
          <div className="navlinks">
            {pages.map((p) => (
              <a
                key={p}
                href={"#" + p}
                aria-current={page === p ? "page" : undefined}
              >
                {p}
              </a>
            ))}
          </div>
          <button aria-label="Toggle theme" onClick={() => theme(!dark)}>
            {dark ? <Sun /> : <Moon />}
          </button>
          <button
            aria-label="Sign out"
            onClick={async () => {
              try {
                await request("logout", {});
                window.dispatchEvent(new Event("signed-out"));
              } catch {
                window.alert("Sign out failed. Retry when connected.");
              }
            }}
          >
            <LogOut />
          </button>
        </nav>
      </header>
      <main>
        <div className="row heading">
          <h1>{page === "Overview" ? "System overview" : page}</h1>
          <button className="refresh" onClick={() => refresh(version + 1)}>
            <RefreshCw size={15} />
            {page === "System" && data
              ? "Refreshed " + new Date(data.now).toLocaleTimeString("en-GB")
              : data?.sample
                ? "Sampled " +
                  new Date(data.sample.at).toLocaleTimeString("en-GB")
                : "Refresh"}
          </button>
        </div>
        {error ? (
          <div className="banner warning" role="alert">
            Houston could not refresh. Previous readings may be outdated.
          </div>
        ) : !data ? (
          <p role="status">Connecting to Houston…</p>
        ) : page === "System" ? null : !data.sample ? (
          <div className="banner">
            Waiting for the first Chita sample. Live status is unknown.
          </div>
        ) : stale ? (
          <div className="banner warning" role="alert">
            Updates interrupted. Showing last known values from{" "}
            {new Date(data.sample.at).toLocaleString("en-GB")}. Current status
            is unknown.
          </div>
        ) : null}
        {data && (
          <Dashboard
            key={route}
            page={page}
            initial={initial}
            data={data}
            stale={stale}
          />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Houston />);
