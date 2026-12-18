# Stack

- Node 24 runs TypeScript directly. Use pnpm 10.28.2 and the tracked pnpm lockfile.
- NestJS 11 hosts Fastify routes, Socket.IO 4 and built static assets. Storage uses synchronous Node SQLite with WAL.
- React 19, Vite 7 and plain CSS render the dashboard. Lightweight Charts draws candles. Vazirmatn supports Persian.
- Technicalindicators supplies indicator calculations. Market and Telegram clients use fetch. Vitest runs unit tests.

Check `package.json` for current versions and scripts before adding a dependency.
