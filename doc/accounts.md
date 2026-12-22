# Accounts and storage

- Derive the account from the verified session on every protected request. Preserve origin checks, POST headers, rate limits and socket ownership checks. Use the existing `post` helper.
- Keep profiles free of hashes, session secrets and Telegram credentials. Scope settings, history, help acknowledgement and Telegram links to the authenticated user. Test two users.
- Use the private DATABASE_URL with a PostgreSQL role scoped to one database. Use bound parameters and numbered SQL migrations in src. Keep state, signal inserts and paper updates in one transaction per account and market. Lock the workspace before settings changes. Signal history retains the latest 100 events by timestamp and ID.
- Test bot changes with mocks. Never use a production token, send live test messages or log personal links.
