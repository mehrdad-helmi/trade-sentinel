# Chita Trade

A read-only multi-market breakout monitor for Nobitex. The server streams public quotes and reconciles candle history, evaluates long and short setups, and records stage changes locally. No exchange login, order endpoints or trading keys.

## Choose a market

Open the pair in the header, search for a symbol and select a USDT or IRT market. Bookmark a route such as `/market/BTCUSDT`. IRT denotes tomans. Each user has separate settings, position, alerts, history and backtest inputs for each pair. The last five other pairs are remembered on this device. Existing account data and candles migrate to ETH/USDT on first start. Sign in again after the rebrand.

ETH/USDT stays monitored by default. Opening another pair loads its history. Saving settings keeps that pair monitored after you leave. The server refreshes the active market list every five minutes. Indicators require enough continuous history for all five timeframes.

## Dashboard and monitoring

Star markets to follow them across devices. The dashboard groups positions by quote currency, ranks liquidation proximity and hides incomplete P/L totals. One manually tracked position per pair. Settings provides new-market defaults, Tehran quiet hours, repeat delay and consolidated reports. Inbox stores up to 200 events per user. Browser notifications require an open client. Telegram links use PUBLIC_ORIGIN.

Manual keeps fixed levels. Hybrid adjusts bands and volume to volatility. Adaptive also derives levels from the previous 24 closed hourly bars. Optional quote turnover and trend filters apply to all modes. The bilingual guide explains each control.

System health is disabled by default. Only the authenticated account matching the optional CHITA_ADMIN_ID numeric user ID can open the system panel in Settings or request its metrics. Assign only an existing verified administrator account.

## Persian webfont

Place the licensed variable webfont from the Farsi numerals folder at `data/fonts/IRANYekanXVFaNumVF.woff2` and the completed `FontLicense.txt` alongside it. In Docker this is `/app/data/fonts/` inside the application container, in the persistent data volume. Give the app read access. Reload the page after installing. No rebuild or restart is required.

Only the single webfont is served to browsers. Keep the original ZIP, font binaries, license and purchase details out of Git. The app uses bundled Vazirmatn when the font is absent or unavailable.

## Start here

1. **Overview** explains the current move. Open **Market → Strategy**, check **Monitor an open position**, and copy direction, entry, full base asset size, margin, leverage and liquidation price from the exchange. Save. Refresh these manually after any change. Never enter exchange credentials.
2. **What if I close?** compares closing immediately, waiting for recent turning points, the entry price, the opposite setup threshold and your warning boundary. The table uses full base asset size × price change, reversing the sign for shorts. Leverage is already reflected in size. Costs and slippage reduce actual proceeds. Break-even excludes costs.
3. **Switch direction** models a separate hypothetical trade at the current sampled price. Enter a new margin, leverage, future price and optionally a new liquidation price. Closing an existing position does not require opening another one. Neither action can be executed in this app.
4. **Technical** retains the chart, OHLCV, long and short checks, raw indicator table and definitions. Hover or tap the chart to inspect a candle. Position details and history are hidden here for screenshots. Configured levels remain visible. This is a display preference, not access control. Browser alerts can still appear.
5. **Backtest** measures how the saved rules behaved historically. **Market → Strategy** controls both strategies, price alerts, the liquidation warning distance and report frequency.

## Storage

PostgreSQL 17 stores account data, settings, signal history, paper trades and shared candles. New installations start empty. A new account has its own private workspace. Back up the database independently from the licensed font volume. Never run two pollers with the same Telegram token.

## Accounts and languages

- Use **New here? Create account** with your display name, username and password. Sign in with username and password. The header shows your display name. **Log out** ends this browser session. Server monitoring continues while you are signed out.
- Names accept up to 64 characters including Persian letters, spaces and ordinary name punctuation. Usernames take 1–32 ASCII letters, digits, dots, underscores or hyphens and are case-insensitive. Passwords accept up to 128 characters with no complexity rule. Choose a unique password. There is no password recovery feature.
- Switch between English and فارسی from the header or Settings. The server stores the selection on your account. Changing it updates the interface, history, notifications and future Telegram messages. Persian uses right-to-left layout, IRANYekanX FaNum with Vazirmatn fallback and Tehran dates. Numeric market inputs use a decimal point. The alert list also accepts Persian digits and commas.
- A new profile starts without a position or custom alerts. At the first successful market cycle, the nearest hourly turning points above and below the current price seed resistance and support. If a side has no recent pivot, a 2% offset is used on that side. These are editable starting points. Both stay fixed until you change them. The monitor evaluates long and short setups whether or not you have a position.

## Connect a Telegram chat

Set TELEGRAM_TOKEN on the server only. Each person opens **Settings → Connect Telegram → Open Telegram** and taps **Start** in a private chat with the bot. Return to Settings to check the last four digits and send a test. Keep your personal link private. It expires after five minutes and works once. Renewing or canceling it invalidates the old link.

One chat can be linked to one account. To switch, disconnect the current chat in Settings before connecting another. A group chat cannot be linked. If the bot is silent, check that it has no active webhook or competing getUpdates poller. Do not share the token with other users. The server needs outbound HTTPS access to Telegram and Nobitex.

## Production

The [staging environment](https://staging.chita.pro) tracks the `staging` branch. See [staging operations](STAGING.md) for deployment, verification, backups and rollback.

See the [production guide](PRODUCTION.md) for Arvan CDN, the encrypted Nginx origin, GitHub Actions, backups and recovery. Keep the local poller stopped when production uses the same Telegram bot.

## Hosting for two people

For local Docker Compose, set POSTGRES_PASSWORD in .env to a long random alphanumeric value before first startup. Keep that value for the life of the database volume. The database has no published host port. The default configuration listens on loopback. Keep the same Compose project to reuse the named volumes. For remote access, place an HTTPS reverse proxy in front of the service, preserve the public Host header and forward Socket.IO upgrades on /socket.io/. Set PUBLIC_ORIGIN to your exact HTTPS origin without a trailing slash. This enables Secure cookies and restricts accepted hosts and browser origins. Keep port 3000 private. No proxy or certificate is installed by this project.

After both accounts exist, set ALLOW_SIGNUP=false and recreate the container. That disables new registration at the server. Open signup otherwise allows anyone who can reach the site to register. Use a private network or restrict access at the proxy while enrolling. Configure rate limits at the proxy as well. The app limits authentication attempts per directly connected IP, which may be shared behind a proxy.

Passwords use salted scrypt. Sessions use random, server-revocable HttpOnly cookies with a seven-day expiry. The server operator can access the PostgreSQL database and bot token. Protect backups and do not share the volume. This is a small single-instance service for trusted users. No public security audit has been performed.

## Run on Windows with Docker Desktop

Start Docker Desktop, then run the following commands from the project root. Open the dashboard at [localhost:3000](http://localhost:3000).

To receive desktop notifications, enable **Browser** notifications and keep the tab open. The server continues monitoring after you close the browser. It cannot send alerts while your computer is asleep or turned off.

```powershell
docker compose up -d --build
docker compose logs -f sentinel
```

Stop with `docker compose down`. The pgdata volume retains PostgreSQL data and monitor retains fonts. Do not expose port 3000 to the internet.

### Local Node.js

Use Node 24 and pnpm 10.28.2. Set DATABASE_URL in .env before starting the server. Tests start an isolated PostgreSQL container with Docker or use TEST_DATABASE_URL from the shell for a disposable database. Run commands from the repository root.

```powershell
npm install -g pnpm@10.28.2
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm start
```

For development, `pnpm dev` builds the UI once and watches server files. Rebuild after editing the frontend. The default bind address is 127.0.0.1. GET /api/status returns the last snapshot. Set DATABASE_URL in .env to a private PostgreSQL database owned by the application role. Run one server per database.

### Configuration and notifications

For Docker, copy .env.example to .env only if you do not already have a file. After editing .env, run `docker compose up -d --force-recreate`. For direct Node execution, restart the process.

A linked chat receives startup notifications by default, sampled price crossings, proximity warnings, fresh stage changes and optional summaries. Delivery is best effort. A successful test means Telegram accepted the message. Messages include prices, levels and warning context, but exclude entry, margin, position size, leverage and profit figures. Browser alerts require an open tab and permission. The server must stay running with network access.

The dashboard, local API and PostgreSQL contain sensitive values. Use a trusted host. Do not share the database. Disabling position tracking clears active position fields but does not erase historical alerts or backups.

## Market data and strategy

- [Public Nobitex candles](https://github.com/nobitex/docs-api/blob/master/source/includes/_market_data.md) supply the latest 5m price. A shared WebSocket supplies recent quotes. Checks run on a ten-second schedule with no overlapping cycles per pair. A paced REST queue handles discovery, history, gaps and stale streams. Busy periods can delay checks. Data uses a five-second close buffer. The forming candle combines available 5m bars for display only. All strategy checks use closed bars. Times on the dashboard use Tehran time.
- Price alerts fire on crossing a selected value in either direction between samples. Liquidation distance is measured from the latest sampled price toward the manually entered boundary. A warning fires on entering the band and again on reaching that boundary. These checks can continue if only a slower interval fails. Brief crossings, network outages, changes in exchange reference price and downtime can lead to missed or late warnings. This cannot protect an account or replace an exchange order.
- Watching waits for a new 1h close crossing the configured resistance upward or support downward by more than 1/300 of the level. The candle must move in that direction with a body of at least 60% of the range and volume of at least 1.5 times the previous 20 bars’ mean by default.
- Breakout waits for a subsequent 15m bar overlapping the level ±1/300 on declining volume. A close beyond the wrong edge resets the retest. Retest waits for a higher low for longs or lower high for shorts, followed by a directional close beyond the intervening extreme and trigger with rising volume.
- Long confirmation requires RSI 50–70, positive MACD histogram, close above EMA20 and no bearish divergence. Shorts mirror this with RSI 30–50, negative histogram, close below EMA20 and no bullish divergence. Divergence compares two recent local extremes within 40 bars.
- An hourly close more than 1/150 of the level in the opposite direction invalidates an active setup. Pending setups expire after 12 hours by default. A confirmed pattern is a historical event and can remain displayed until invalidation or a new crossing. Check signal time and current conditions before interpreting it.
- Automatic levels cluster hourly highs and lows with two neighbors on either side from the last 160 bars. Tolerance is the larger of 0.25 ATR and 0.1% of price. Up to three levels per side appear. They never silently move your configured thresholds.
- Startup without recent state and strategy edits reconstruct up to 48 hours silently. Signals older than two minutes are not pushed. The last 100 notices persist. Price alerts compare successive observations and cannot reconstruct every tick during downtime.

## Historical simulation

Select a 1–90 day lookback with a whole-day end offset (90 days combined), direction, holding period and estimated per-side costs. The server stores up to 21 days of contiguous local 15m and hourly candles and requests older data when available. Coverage may be shorter due to source retention, gaps or the indicator warm-up. Check the actual timestamps. A test starts in Watching and replays closed candles in time order. It enters at the next 15m open after confirmation and exits at a stop, target or time limit. Trades do not overlap. It assumes 1× exposure, charges estimated fees and slippage on both notionals, compounds completed returns and measures drawdown at exits only. Opening gaps fill at the open and ambiguous bars stop out first. Liquidation and financing are excluded. The optional final 30% holdout excludes trades crossing its boundary. The last 30 summaries are saved per account for comparison. Small samples and levels selected with hindsight can mislead. Zero completed trades means no performance estimate.

## Stack

TypeScript, NestJS with Fastify, PostgreSQL with node-postgres, Socket.IO, React, Vite and TradingView Lightweight Charts™. See [strategy](src/engine.ts), [position model](src/model.ts), [market data](src/market.ts) and [tests](test).
