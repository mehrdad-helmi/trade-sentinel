# Trade Sentinel

Read only the relevant topics below. Follow the current task and verify behavior in code.

- Keep ETH/USDT monitoring read-only. Never submit orders or request exchange credentials.
- Localize every feature in English and Persian, including errors and notifications. Explain user-facing changes in both Markdown guides in the same commit.
- Keep accounts isolated. Never commit secrets, live data or personal trading examples.
- Run `pnpm test` and `pnpm build` before delivery. A push to `main` deploys automatically. Push only finished, authorized changes. Leave deployment files and infrastructure alone unless explicitly requested.

| Task | Read |
| --- | --- |
| Locate code | [File map](doc/files.md) |
| Understand data flow | [Architecture](doc/architecture.md) |
| Check versions and dependencies | [Stack](doc/stack.md) |
| Implement a change | [Coding conventions](doc/style.md) |
| Add UI, messages or help | [Localization](doc/i18n.md) |
| Change market rules or alerts | [Strategy](doc/strategy.md) |
| Change auth or persistence | [Accounts](doc/accounts.md) |
| Run or verify locally | [Testing](doc/testing.md) |
