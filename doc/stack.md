# Stack

- Node 24 runs TypeScript directly. Use pnpm 10.28.2 and the tracked pnpm lockfile.
- NestJS 11 hosts Fastify routes, Socket.IO 4 and built static assets. Storage uses PostgreSQL 17 through an asynchronous node-postgres pool of up to five connections.
- React 19, Vite 7 and plain CSS render the dashboard. Lightweight Charts draws candles. Persian uses the operator-supplied IRANYekanX FaNum variable WOFF2 via `web/persianFont.ts`. Vazirmatn is the bundled fallback.
- Technicalindicators supplies indicator calculations. Market and Telegram clients use fetch. Vitest runs unit tests.

Check `package.json` for current versions and scripts before adding a dependency.
