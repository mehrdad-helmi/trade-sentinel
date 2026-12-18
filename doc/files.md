# File map

| Area | Entry points |
| --- | --- |
| HTTP, sockets, polling, user snapshots | `src/server.ts` |
| Candle fetching and archive | `src/market.ts` |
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
