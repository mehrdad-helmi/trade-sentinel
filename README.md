# Trade Sentinel

A read-only ETH/USDT breakout monitor for Nobitex. The server polls public candles, evaluates a long setup, and records stage changes locally. No exchange login, order endpoints or trading keys.

## اجرا در ویندوز

با Docker Desktop از ریشهٔ پروژه دستور زیر را اجرا کنید. داشبورد در [localhost:3000](http://localhost:3000) باز می‌شود. برای دریافت هشدار دسکتاپ، Alerts را فعال و تب را باز نگه دارید. با بسته شدن مرورگر، سرور همچنان پایش را انجام می‌دهد. هنگام خاموشی یا خواب سیستم هشداری ارسال نمی‌شود.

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

برای تلگرام، یک ربات شخصی با BotFather ایجاد کنید، در گفت‌وگوی خصوصی ربات Start را بزنید و TELEGRAM_TOKEN و TELEGRAM_CHAT_ID را فقط در فایل محلی .env وارد کنید. برای دریافت شناسه می‌توانید قبل از راه‌اندازی سرویس از getUpdates ربات خودتان استفاده کنید. توکن را در ریپو، اسکرین‌شات یا گزارش خطا قرار ندهید.

Browser notifications need permission and an open connected tab on localhost or HTTPS. Telegram sends the pair, stage, price, level and candle close time to your configured chat. Only the most recent transition under two minutes old is sent per poll. Delivery is best effort with no retries. Check history after interruptions. First boot and gaps of 48 hours or more silently reconstruct the last 48 hours. Up to 100 changes per level are retained in the snapshot between resets.

## How the setup works

- Source [Nobitex public OHLCV](https://github.com/nobitex/docs-api/blob/master/source/includes/_market_data.md). The latest 5m candle close supplies the headline price. The chart and checks use only closed candles. The server waits five seconds past the exchange boundary and polls again ten seconds after each cycle. Longer frames refresh at rollover. Missing, stale or malformed series suspend evaluation. Times use Tehran UTC+03:30.
- Watching → Breakout when an hourly bullish candle crosses from a prior close at or below 1505 to above 1505, body at least 60% of range and volume at least 1.5 times the previous 20 bars' mean.
- Breakout → Retest on a later 15m candle overlapping 1495–1505, closing at or above 1495 with lower volume than its predecessor. A 15m close below the zone resets the retest.
- Require a higher pivot low with one neighbor on each side after the retest low. Confirm on a bullish 15m close above both the intervening high and 1505 with increasing volume, RSI(14) from 50 to 70, positive MACD(12,26,9) histogram, close above EMA20 and no bearish RSI divergence. Divergence compares the two most recent local highs within 40 bars.
- Hourly close below 1490 invalidates an active or confirmed setup. Pending setups expire after 12 hours. A fresh crossing can start a new cycle. The checklist reflects current closed values, while the stage remembers prior events.
- Indicators include ATR(14), Bollinger bands (20, 2), EMA 20/50/200, Tehran daily VWAP from closed intraday bars through 1h, and retracements from the rolling 50-bar high and low. These are heuristics. No backtest or profitability claim. A confirmed setup is not an order or a guarantee.

## Stack

TypeScript, NestJS with Fastify, Node SQLite, Socket.IO, React, Vite and TradingView Lightweight Charts™. The strategy lives in [src/engine.ts](src/engine.ts) and tests in [test/engine.test.ts](test/engine.test.ts).
