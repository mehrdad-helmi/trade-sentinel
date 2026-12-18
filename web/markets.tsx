import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Search, X, Check } from "lucide-react";
import { initialPair, pair, validSymbol } from "../src/pairs";
import { MarketContext, useCopy } from "./account";

function route() {
  const value = location.pathname.split("/")[2]?.toUpperCase();
  return validSymbol(value) ? value : initialPair;
}
export function MarketRoute({
  children,
}: {
  children: (symbol: string, select: (s: string) => void) => ReactNode;
}) {
  const [symbol, set] = useState(route);
  useEffect(() => {
    function pop() {
      set(route());
    }
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  function select(s: string) {
    if (s === symbol) return;
    window.history.pushState(null, "", "/market/" + s);
    set(s);
  }
  return (
    <MarketContext.Provider value={symbol}>
      {children(symbol, select)}
    </MarketContext.Provider>
  );
}
export function MarketPicker({
  symbol,
  markets,
  select,
  uid,
}: {
  symbol: string;
  markets: string[];
  select: (s: string) => void;
  uid: number;
}) {
  const { t } = useCopy();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [query, search] = useState("");
  const [open, show] = useState(false);
  const key = "chita.recent." + uid;
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    if (!markets.includes(symbol)) return;
    let list: string[] = [];
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(raw)) list = raw.filter(validSymbol);
    } catch {}
    const next = [symbol, ...list.filter((v) => v !== symbol)].slice(0, 6);
    localStorage.setItem(key, JSON.stringify(next));
    setRecent(next);
  }, [key, symbol, markets]);
  const term = query.toUpperCase().replace(/\s|\//g, "");
  const previous = recent.filter(
    (s) => markets.includes(s) && s !== symbol && !term,
  );
  const matches = markets
    .filter((s) => s.includes(term) && !previous.includes(s))
    .sort((a, b) => Number(b.startsWith(term)) - Number(a.startsWith(term)));
  function row(s: string) {
    const { base, quote } = pair(s);
    return (
      <button
        key={s}
        className={s === symbol ? "selected" : ""}
        aria-pressed={s === symbol}
        onClick={() => {
          dialog.current?.close();
          select(s);
        }}
      >
        <bdi dir="ltr">
          <strong>{base}</strong> / {quote}
        </bdi>
        {s === symbol && <Check size={16} />}
      </button>
    );
  }
  return (
    <>
      <button
        className="pair-button"
        aria-label={t("market.select") + " · " + pair(symbol).label}
        onClick={() => {
          search("");
          show(true);
          dialog.current?.showModal();
          field.current?.focus();
        }}
      >
        <bdi dir="ltr">{pair(symbol).label}</bdi>
        <ChevronDown size={16} />
      </button>
      <dialog
        ref={dialog}
        className="market-picker"
        aria-labelledby="market-title"
        onClose={() => show(false)}
      >
        <section>
          <h2 id="market-title">{t("market.select")}</h2>
          <button
            aria-label={t("market.close")}
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
        </section>
        <div className="market-search">
          <Search size={18} />
          <input
            aria-label={t("market.search")}
            placeholder={t("market.search")}
            type="search"
            autoComplete="off"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              if (dialog.current) dialog.current.scrollTop = 0;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && term && matches.length) {
                dialog.current?.close();
                select(matches[0]);
              }
            }}
          />
        </div>
        {open && (
          <div className="pair-list" key={term}>
            {!!previous.length && (
              <>
                <h3>{t("market.recent")}</h3>
                {previous.map(row)}
              </>
            )}
            <h3>{t("market.all")}</h3>
            {matches.map(row)}
            {!matches.length && <p>{t("market.empty")}</p>}
          </div>
        )}
      </dialog>
    </>
  );
}
