# Accounts and storage

- Derive the account from the verified session on every protected request. Preserve origin checks, POST headers, rate limits and socket ownership checks. Use the existing `post` helper.
- Keep profiles free of hashes, session secrets and Telegram credentials. Scope settings, history, help acknowledgement and Telegram links to the authenticated user. Test two users.
- SQLite lives in `data/monitor.sqlite`. Prefer additive, repeatable schema updates. Handle old workspace JSON before reading new fields. Use bound SQL parameters.
- Test bot changes with mocks. Never use a production token, send live test messages or log personal links.
