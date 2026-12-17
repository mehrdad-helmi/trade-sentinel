# Trade Sentinel

A read-only ETH/USDT breakout monitor for Nobitex. The server polls public candles, evaluates long and short setups, and records stage changes locally. No exchange login, order endpoints or trading keys.

## Start here

1. **Overview** explains the current move. Open **Settings**, check **Monitor an open position**, and copy direction, entry, full ETH size, margin, leverage and liquidation price from the exchange. Save. Refresh these manually after any change. Never enter exchange credentials.
2. **What if I close?** compares closing immediately, waiting for recent turning points, the entry price, the opposite setup threshold and your warning boundary. The table uses full ETH size × price change, reversing the sign for shorts. Leverage is already reflected in size. Costs and slippage reduce actual proceeds. Break-even excludes costs.
3. **Switch direction** models a separate hypothetical trade at the current sampled price. Enter a new margin, leverage, future price and optionally a new liquidation price. Closing an existing position does not require opening another one. Neither action can be executed in this app.
4. **Technical** retains the chart, OHLCV, long and short checks, raw indicator table and definitions. Hover or tap the chart to inspect a candle. Position details and history are hidden here for screenshots. Configured levels remain visible. This is a display preference, not access control. Browser alerts can still appear.
5. **Backtest** measures how the saved rules behaved historically. **Settings** controls both strategies, price alerts, the liquidation warning distance and report frequency.

## Upgrade from 0.3

Run `git pull --ff-only` and `docker compose up -d --build` from the existing checkout. Keep the same Compose project and volume. The old monitor table is preserved. New two-way states and history start separately. Existing Telegram credentials still work if valid. Startup notifications default to on. The first run seeds resistance from LEVEL, support at 96% of that value and a price alert at LEVEL. These are editable examples, not detected trading levels. Saved UI settings take precedence over later LEVEL changes.

## Run on Windows with Docker Desktop

Start Docker Desktop, then run the following commands from the project root. Open the dashboard at [localhost:3000](http://localhost:3000).

To receive desktop notifications, enable **Browser** notifications and keep the tab open. The server continues monitoring after you close the browser. It cannot send alerts while your computer is asleep or turned off.

```powershell
docker compose up -d --build
docker compose logs -f sentinel
```

Stop with `docker compose down`. The named volume retains the database. Keep the service local. It has no authentication. Do not expose port 3000 to the internet.

### Local Node.js

Use Node 24 and pnpm 10.28.2. Run commands from the repository root.

```powershell
npm install -g pnpm@10.28.2
pnpm install --frozen-lockfile
pnpm test
pnpm build
pnpm start
```

For development, `pnpm dev` builds the UI once and watches server files. Rebuild after editing the frontend. The default bind address is 127.0.0.1. GET /api/status returns the last snapshot. Data lives in data/monitor.sqlite. Run one server per database.

### Configuration and notifications

Optional. Copy .env.example to .env using `Copy-Item .env.example .env`. Set LEVEL to a positive resistance in USDT. The distances below scale proportionally with LEVEL. Restart the Node process or rerun Compose after changes. Keep .env private.

To enable Telegram alerts, create a personal bot with BotFather and select **Start** in a private chat with your bot. Before starting Trade Sentinel, you can use the bot’s `getUpdates` method to find your chat ID. Set `TELEGRAM_TOKEN` and `TELEGRAM_CHAT_ID` only in your local `.env` file. Keep the token out of the repository, screenshots, and error reports.

Open **Overview → Signal history → Test Telegram** to send a real test. Configured means credentials are present. Sent means Telegram accepted the message. Delivery is best effort. There is no retry queue after failed delivery. Only use a private chat. A configured bot receives startup messages by default, sampled price crossings, proximity warnings, fresh stage changes and optional summaries. Notifications include public prices, levels and warning context. They exclude entry, margin, size, leverage and profit figures. Browser alerts require an open tab and permission. The server must stay running with network access.

The dashboard, local API and SQLite contain sensitive values. Only use this on a trusted computer. Keep the default loopback binding and use localhost or 127.0.0.1. Do not share the database. Disabling position tracking clears active position fields but does not erase historical alerts or backups.

## Market data and strategy

- [Public Nobitex candles](https://github.com/nobitex/docs-api/blob/master/source/includes/_market_data.md) supply the latest 5m price. The next poll starts ten seconds after each cycle. Data uses a five-second close buffer. The forming candle combines available 5m bars for display only. All strategy checks use closed bars. Times on the dashboard use Tehran time.
- Price alerts fire on crossing a selected value in either direction between samples. Liquidation distance is measured from the latest sampled price toward the manually entered boundary. A warning fires on entering the band and again on reaching that boundary. These checks can continue if only a slower interval fails. Brief crossings, network outages, changes in exchange reference price and downtime can lead to missed or late warnings. This cannot protect an account or replace an exchange order.
- Watching waits for a new 1h close crossing the configured resistance upward or support downward by more than 1/300 of the level. The candle must move in that direction with a body of at least 60% of the range and volume of at least 1.5 times the previous 20 bars’ mean by default.
- Breakout waits for a subsequent 15m bar overlapping the level ±1/300 on declining volume. A close beyond the wrong edge resets the retest. Retest waits for a higher low for longs or lower high for shorts, followed by a directional close beyond the intervening extreme and trigger with rising volume.
- Long confirmation requires RSI 50–70, positive MACD histogram, close above EMA20 and no bearish divergence. Shorts mirror this with RSI 30–50, negative histogram, close below EMA20 and no bullish divergence. Divergence compares two recent local extremes within 40 bars.
- An hourly close more than 1/150 of the level in the opposite direction invalidates an active setup. Pending setups expire after 12 hours by default. A confirmed pattern is a historical event and can remain displayed until invalidation or a new crossing. Check signal time and current conditions before interpreting it.
- Automatic levels cluster hourly highs and lows with two neighbors on either side from the last 160 bars. Tolerance is the larger of 0.25 ATR and 0.1% of price. Up to three levels per side appear. They never silently move your configured thresholds.
- Startup without recent state and strategy edits reconstruct up to 48 hours silently. Signals older than two minutes are not pushed. The last 100 notices persist. Price alerts compare successive observations and cannot reconstruct every tick during downtime.

## Historical simulation

Select a 3, 7 or 14 day lookback, direction, holding period and estimated per-side costs. The server stores up to 21 days of contiguous local 15m and hourly candles and requests older data when available. Coverage may be shorter due to source retention, gaps or the indicator warm-up. Check the actual timestamps. A test starts in Watching and replays closed candles in time order. It enters at the next 15m open after confirmation and exits at the end of the chosen horizon. Trades do not overlap. It assumes 1× exposure, charges estimated fees and slippage on both notionals, compounds completed returns and measures drawdown at exits only. There is no intratrade liquidation, stop, financing or execution model. Small samples and levels selected with hindsight can mislead. Zero completed trades means no performance estimate.

## Stack

TypeScript, NestJS with Fastify, Node SQLite, Socket.IO, React, Vite and TradingView Lightweight Charts™. See [strategy](src/engine.ts), [position model](src/model.ts), [market data](src/market.ts) and [tests](test).
