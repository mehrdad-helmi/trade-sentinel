# File map

| Area | Entry points |
| --- | --- |
| HTTP, sockets, polling, user snapshots | `src/server.ts` |
| Market catalog, symbols and user state | `src/workspaces.ts`, `src/pairs.ts` |
| Stream, REST queue, shared feed and archive | `src/transport.ts`, `src/feed.ts`, `src/market.ts` |
| Analysis worker and frame cache | `src/compute.ts`, `src/worker.ts`, `src/analysis.ts` |
| Pair picker and browser history | `web/markets.tsx` |
| Indicators, state transitions, replay and simulation | `src/engine.ts` |
| Shared types, defaults, validation, levels and P/L | `src/model.ts` |
| Price and risk checks, bot transport | `src/alerts.ts`, `src/telegram.ts` |
| Sessions, accounts and bot links | `src/accounts.ts` |
| Translation service, catalogs and market narratives | `src/i18n.ts`, `src/locales/`, `src/locale.ts` |
| Auth, preferences and Telegram UI | `web/account.tsx` |
| Tabs, live dashboard, chart and styles | `web/app.tsx`, `web/chart.tsx`, `web/style.css` |
| Settings, scenarios and backtest UI | `web/tools.tsx` |
| Welcome, guide rendering and content | `web/help.tsx`, `web/helpTable.ts`, `web/help/*.md` |
| Regression tests | `test/*.test.ts` |
| Install prompt, icons, manifest and offline shell | `web/install.tsx`, `web/public/`, `web/build.mjs`, `web/sw.js` |
| Portfolio, watchlist, notification inbox and saved runs | `src/portfolio.ts`, `src/center.ts`, `web/portfolio.tsx` |
| Sparklines and equity curve | `web/line.tsx` |
| Houston service, metrics, application controls and admin UI | `src/houston/`, `houston/`, `ops/houston-stats.py`, `ops/houston-control.py`, [operations](../HOUSTON.md) |
