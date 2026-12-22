# Local verification

From the repository root with Node 24 and pnpm installed, run `pnpm install --frozen-lockfile` for a fresh checkout, then `pnpm test` and `pnpm build`. The build runs TypeScript checks and Vite.

- `pnpm dev` builds the UI once and watches the server. Rebuild after UI edits. `pnpm start` serves the built app at `http://127.0.0.1:3000` by default. Configure DATABASE_URL for a disposable PostgreSQL database and leave Telegram unconfigured.
- Use deterministic candles, mocked network calls and a fresh PostgreSQL schema per database test. Vitest starts and removes a PostgreSQL 17 container by default. Alternatively set TEST_DATABASE_URL in the shell for a disposable database with schema creation rights. Add a regression case for changed behavior.
- For UI changes, check mobile and desktop, both languages, both themes, and relevant loading or error paths. Verify account-specific behavior survives reload and stays separate across users.
- Review `git diff --check` and the staged file list before committing.
- For PWA changes, use `pnpm build` so the worker includes the Vite asset hashes. Check offline guide reload, installation and the cache contents. Keep API and socket requests network-only.
