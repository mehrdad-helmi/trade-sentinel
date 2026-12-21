# Chita Trade

## What Chita Trade does

Chita Trade watches **Nobitex markets**. In ETH/USDT the price tells you how many USDT one ETH costs. Chita Trade reads public candles. It cannot see your exchange account, place orders, close a position or protect it from liquidation.

### Choose a market

Tap the pair in the header, type a symbol such as BTC, then select BTC/USDT or BTC/IRT. The first symbol is the asset you measure your position in. Use the second for prices, margin and profit or loss. IRT means tomans (10 rials each). Check the unit before copying a number.

Use **Recently viewed** for up to five other pairs on this device, bookmark a link such as `/market/BTCUSDT`, or use your browser’s Back button. Save edits before switching. Each pair has separate levels, position, price alerts, history and backtests. Language and Telegram belong to your account.

ETH/USDT keeps your existing data and stays monitored. Opening another market previews it. **Save settings** to keep monitoring it in the background. The first load can take time. New listings may lack enough daily candles. If data is unavailable, wait for updates or select another pair.

### Your first five minutes

1. Open **Overview** and check Live and the Tehran timestamp. Read the short explanation, then compare the long and short setups.
2. Open **Market → Strategy** to review the two price levels, enter a position if you have one and save your alerts. You can use every market tool without a position.
3. Use **Technical** for the underlying numbers and **Backtest** to replay your saved rules. Return here through **Help** at any time.

### Reading comparisons

In both languages, read each numeric comparison from left to right. In **18% / 60%**, the candle body is 18% and the minimum is 60%. A range such as **50–70** starts with the lower value. Sizes, currencies and leverage stay together, for example **0.35 ETH** and **4×**.

In Persian, IRANYekanX FaNum displays Persian digits when installed. This changes how numbers look without changing input values or calculations.

### Your account

Choose English or Persian before creating an account. Enter your display name, username and password. Sign in later with the last two. Your saved language returns on login. Change it in the header or Settings to update the interface and future alerts.

The moon or sun changes the theme for this browser. Check the name in the header before entering private figures. Log out on shared devices. Server monitoring continues while you are signed out.

## Read the market

On phones, tap the bell in the header to toggle browser alerts. The arrow beside your name signs you out. Placeholder bars appear while data loads. Check the time axis below volume and the four indicator values beneath it. The footer shows the quote currency and time zone.

The server checks for new data about ten seconds after each cycle. **Live** means recent data is arriving. **Paused** means the display may be stale. Compare the timestamp with the exchange before relying on a number. The connection retries automatically.

1. Choose **5m, 15m, 1h, 4h or 1d**. Each candle covers that length of time. Start with 4h or 1d for context, then check 1h and 15m for the setup.
2. Hover or tap a candle. O and C are the opening and closing prices. H and L show its highest and lowest prices. Vol is the amount traded in the base asset. The thin wicks show the extremes and the thick body connects open and close.
3. Turn off **Live candle** to hide the unfinished bar. The headline uses the latest five-minute sample. The last close and indicators use completed bars, so they can differ.
4. Switch **Long** or **Short** in the setup monitor. The dashed line and percentage change to the selected resistance or support. Both directions keep running.

### Where price has turned

Support is an area where earlier declines stalled. Resistance is where advances stalled. Chita Trade groups nearby hourly highs and lows from the last 160 bars. More pivots mean more past turns, with no guarantee of another. Up to three areas on each side update as the market moves.

## Dashboard and watchlist

Open **Market**, choose a pair and tap the star beside it. In **Dashboard** each starred card shows the latest sampled price, the last 24 hourly closes, levels and long and short stages. Tap the pair to open it. The picker lists open positions first, followed by other favorites, recent pairs and remaining markets. Removing the star stops watchlist tracking. ETH/USDT and pairs with saved settings stay monitored.

1. Open **Market → Strategy**. Enter the full position details and save. Repeat for another pair. You can track one open position per pair. Update or clear it manually after changes on Nobitex.
2. Open **Dashboard**. Positions closest to the liquidation price appear first. Distance uses the current sampled price. A negative distance means the sample passed your entered boundary. Check the exchange directly.
3. Read committed margin and unrealized profit or loss separately for USDT and IRT. The percentage divides estimated profit by committed margin. If any price is stale, the affected currency’s total profit is hidden. Active price levels count configured crossing levels on live pairs.
4. Check **Levels and alerts** and **Latest notifications**. On a phone use the bottom bar to switch sections.

## Inbox and delivery

In **Inbox**, tap **Filters** to narrow the latest 200 events by market, category or priority. The number beside Filters counts active selections. **Clear filters** resets these selections. **Unread only** works independently. Tap a market to open it. Mark individual messages read or unread. **Mark all as read** applies to the whole inbox. **Market → Alerts** shows this pair’s events. Reconstructed historical signals stay in Signal history.

In **Settings**, enter quiet hours in Tehran time. For example, 23 to 7 silences ordinary delivery overnight. Equal hours disable quiet time. Liquidation alerts bypass quiet hours. Repeat delay suppresses repeat delivery of the same event title on a pair for the specified minutes. Zero allows repeats. Identical events at the same time are recorded once.

Use **Market → Strategy** to mute a pair, including liquidation delivery. Inbox records remain. In **Settings** choose a combined report every 1, 4 or 24 hours, or Off. It includes monitored, unmuted markets. Opening a browser alert takes you to its market. Keep a tab or installed app open for browser alerts. Telegram market links require the public site URL.

## Choosing a strategy

**Settings** supplies defaults for newly initialized markets. **Market → Strategy** overrides them for one pair. Presets load volume, body and deadline together. Flexible allows more candidates. Strict demands stronger candles and a shorter deadline. Review the numbers and save.

- **Manual** uses your fixed levels and the percentages described below.
- **Hybrid** keeps your levels and adjusts the width around them. The band is one quarter of the previous 24 hours’ average true range, with a floor of 0.1% of the previous close and a cap of 40% of support. Breakout requires one band, retest uses both sides, and invalidation uses two bands in the opposite direction.
- **Adaptive** uses nearby confirmed hourly pivots and prior 24-bar extremes instead of your manual prices. Both variable modes raise the volume multiple by up to 50% as volatility rises. Pending setups retain their original thresholds.
- **Minimum hourly turnover** uses average close times volume over the previous 20 hourly bars in the quote currency. Zero disables it. The **Hourly trend agreement** switch requires the hourly EMA 20 above EMA 50 for longs or below it for shorts, alongside the existing 15-minute confirmation checks.

## Settings explained

**Save settings** applies your position, alerts and strategy together. Language and Telegram changes take effect separately. Changing any of the five strategy fields rebuilds the two setups from recent candles without sending old alerts. It also changes the rules used by your next backtest.

### Account and notifications

- **Account language** changes the interface, guide and future messages for your account.
- **Telegram** connects one private chat. Open the personal link, tap Start within five minutes and send a test. Renew replaces the link, Cancel invalidates it and Disconnect stops messages to that chat.
- **Browser notifications** and the **theme** are in the header. Browser alerts require permission and an open tab. The theme choice stays in this browser.

### My position

Enable **Monitor an open position** only if you want position estimates. Copy all six fields from Nobitex and update them after each change. Clearing the checkbox and saving removes the position from Chita Trade. Your exchange position stays open.

- **Direction** selects Long for exposure to a rise or Short for exposure to a fall. Both market setups still run.
- **Entry price** is the average opening price per unit of the base asset. This is the break-even price before costs.
- **Full size** is the entire base asset amount. With 0.2 ETH, a 10 USDT price move changes gross profit or loss by 2 USDT.
- **Margin** is the collateral in the quote currency. Chita Trade uses it to estimate remaining margin and the percentage gained or lost.
- **Leverage** is the exchange multiplier (1–125 accepted). Full size already includes it. Do not multiply the size again.
- **Exchange liquidation price** is the boundary shown by Nobitex, below entry for a long and above entry for a short. Update it if margin changes.

### Alerts and reports

- **Price crossings** accepts up to 20 positive prices separated by commas or spaces. A move across a price in either direction between samples triggers an alert. Clear and save to remove them.
- **Liquidation warning** applies to a tracked position. Enter 0.1–100%, default 5%. At a sampled price of 2,000, a short liquidation price of 2,100 is 5% away. Entering that band triggers a warning. A larger percentage warns earlier. Brief moves can be missed.
- **Market summary** sends a report every 15, 30, 60, 240 or 1,440 minutes. Off is the default and leaves event alerts enabled. Saving settings restarts the interval.
- **Send Telegram on startup** is on by default. It tells a linked chat when the server restarts, independently of login.

### Strategy levels

**Long resistance** is the ceiling to watch for an upward break. **Short support** is the floor to watch for a downward break. Enter positive prices in the selected quote currency with support below resistance. The hourly trigger sits about 0.33% beyond each level. The saved levels stay fixed until you edit them.

The next three tables describe how the filters behave. The ranges are examples for interpreting your inputs. Chita Trade uses your exact number for both directions. Passing a filter alone does not confirm a trade.

### Minimum volume × average

Divide the breakout hour’s volume by the average of the previous 20 completed hours. With a 100 ETH average and a **1.5** minimum, 150 ETH passes and 149 ETH fails. Enter 1.5 for 50% above average.

| Minimum | What can pass |
| --- | --- |
| 0.1 to under 1 | Even a below-average hour can qualify. At 0.5, half the usual volume is enough. |
| 1 to under 1.5 | Requires at least normal activity. At 1.2, volume must be 20% above average. |
| **1.5 to under 2** | **Default 1.5** requires at least 50% extra volume. Ordinary hours are filtered out. |
| 2 to under 3 | Requires at least double the average. Fewer breakouts pass. |
| 3 to 20 | Only large spikes qualify. At 20, volume must reach twenty times the average. |

### Minimum candle body %

The body is the gap between the open and close, ignoring direction. Divide it by the full high-to-low range and multiply by 100. A move from 100 to 106 inside a 98–108 range gives 6 ÷ 10 = **60%**. The candle must still close in the breakout direction.

| Minimum | How much of the range must be body? |
| --- | --- |
| 0 to under 30% | Small bodies and long wicks can pass. Zero removes the size requirement. |
| 30 to under 50% | Wicks together can still be longer than the body. |
| 50 to under 70% | At least half the range. At the **60% default**, wicks together can cover at most 40%. |
| 70 to under 90% | Most of the range must be body. A large pullback before the close can disqualify the candle. |
| 90 to 100% | Almost no room for wicks. At 100%, both wicks must be absent. |

### Hours to confirm

The clock starts at the **close of the qualifying hourly candle**. The retest and confirmation must both happen before the deadline on completed 15-minute bars. A retest never restarts the clock.

| Time allowed | What the window means |
| --- | --- |
| Exactly 1 hour | **Confirmation is impossible.** The form accepts 1, but only three 15-minute bars close before expiry. The pattern needs at least four. |
| Over 1 to under 4 hours | Only quick setups have time for a retest, a new pivot and another push. |
| 4 to under 8 hours | Allows a pullback and recovery within a few hours. Slower setups expire. |
| 8 to under 12 hours | Allows a longer pause before the second move, still under half a day. |
| **12 to under 24 hours** | **Default 12 hours** allows half a day. A morning breakout can confirm later that day. |
| 24 to 48 hours | Allows one or two days. Review whether the original level still matters after a long delay. |

For a 10:00 breakout and a 12-hour window, 21:45 is the last eligible 15-minute close. At 22:00 a pending setup expires unless invalidated first. A fresh crossing is needed. This timer never closes a position or sets a holding period.

## Set levels and follow a setup

In **Market → Strategy**, enter resistance above support and save. New accounts start with nearby hourly turning points, or a 2% offset where none is found. Your saved levels stay fixed. Review them when the automatic areas move. Editing strategy rules rebuilds recent history silently.

1. **Watching** waits for a new hourly close more than about 0.33% above resistance for a long or below support for a short. A wick alone does not count.
2. **Breakout** requires a candle in that direction. Default minimum volume is 1.5 times the previous 20 bars’ average. Minimum body is 60% of the high-to-low range. Raising either filter reduces qualifying moves.
3. **Retest** means a later 15-minute candle revisited the band within about 0.33% of the level on lower volume. A close through the wrong edge resets this step.
4. **Confirmed** requires a higher low then a push above the intervening high for longs, or a lower high then a break below the intervening low for shorts. The close must pass the trigger with rising volume and the momentum checks.

### When the idea stops applying

The setup card shows the strategy mode, current resistance for longs or support for shorts, and the breakout trigger. Manual levels stay fixed. Adaptive levels can change as new candles close.

**Invalidated** records the hourly candle that ended the previous setup. Its timestamp is the candle’s closing time in Tehran. Compare its closing price with the invalidation threshold shown for that event. A long ends below that threshold and a short ends above it. In Manual mode the threshold is about 0.67% beyond the reference level. Older records may lack event details.

The checks below show the latest completed candles. A price recovery alone leaves the prior setup invalidated. A new qualifying hourly breakout must cross the trigger with the required direction, body, volume and any enabled filters.

**Expired** means the pending setup ran out of time. Change the 12-hour default under Market → Strategy. A confirmation can stay visible long after it happened. Check its time and the latest bars.

## Track a position and compare exits

A **long** gains when price rises. A **short** gains when it falls. Margin is the collateral you commit. Leverage increases exposure for a given margin and magnifies both gains and losses.

1. In **Market → Strategy**, enable position monitoring. Copy direction, entry price, full position size, margin in the quote currency, leverage and liquidation price from the exchange. Use the full size once. The exchange has already applied leverage.
2. Save and return to **Overview**. Gross profit or loss for a long equals (current price − entry) × size. Reverse the sign for a short. Fees and financing can change the final amount.
3. Open the exit comparison. Compare closing now, recent turning points, entry before costs, the opposite trigger and the warning boundary. Read the change versus now, estimated margin left and distance to liquidation. These are scenarios. No order is sent.
4. After changing the position, update every affected field. After closing, clear the monitoring checkbox and save. Earlier alerts remain in history.

### Simulate switching direction

Enter new margin, leverage, a future price and optionally the new liquidation price. The calculator assumes closing now and opening the opposite side at the current quote. Combined P/L includes the old result. Try an adverse price too. Without a valid new liquidation price, the calculator cannot check that boundary. Staying flat means no new exposure.

## Alerts and Telegram

1. In **Market → Strategy**, enter up to 20 prices separated by commas. Save. A crossing in either direction between successive samples can trigger a notice. Remove a price and save to stop tracking it.
2. Set the liquidation warning percentage. For example, 5% warns when the distance to the entered boundary falls to 5% of the sampled price or less. Reaching the boundary can trigger another warning. Always check the exchange reference price.
3. Choose a market summary interval or Off. Enable startup messages if you want a Telegram notice when the server restarts.
4. Select **Connect Telegram**, open the personal link and tap **Start** in a private chat within five minutes. Keep the link private. Renew or cancel an unused link if needed. Verify the last digits in Settings and send a test. Disconnect before switching chats. One chat belongs to one account.
5. For desktop alerts, press **Browser off**, allow notifications and keep the tab open. Press again to disable. Telegram works with the browser closed while the server is online.

### If a message seems missing

Check **Signal history** for recent events and Telegram delivery status. It keeps up to 100 notices. A successful test means Telegram accepted the message. Setup messages follow fresh stage changes, not every poll. Rebuilt history and stale signals may be silent. Brief price moves or outages can be missed. Alerts cannot replace exchange risk controls.

## Read the technical view

Open **Technical** and select an interval in the table to inspect its chart. Use the indicator definitions for detail. This view hides personal position figures and signal history. The header, configured levels and incoming notifications can still reveal information in screenshots.

- **EMA 20, 50 and 200** are averages that emphasize recent prices. Compare price with short and long averages to see whether timeframes agree.
- **RSI 14** measures recent momentum on a 0–100 scale. The 15-minute filter uses 50–70 for longs and 30–50 for shorts. Extreme values alone cannot time a reversal.
- **MACD Δ** is MACD minus its signal line. Long confirmation needs a positive value and a close above EMA 20. Shorts need a negative value and a close below EMA 20.
- **Divergence** means price and momentum disagree at recent turning points. Bearish divergence blocks long confirmation and bullish divergence blocks short confirmation.
- **ATR** measures typical movement in price units. **Bollinger bands** show spread around an average. Neither gives a direction by itself.
- **VWAP** weights prices by traded volume. A dash means unavailable. **Fibonacci** levels mark fractions of a recent range, useful as comparison points.

## Run a backtest

A backtest asks how your current rules would have behaved on earlier candles. It does not replay your personal position.

1. Save your levels and filters. In **Backtest** choose long or short, 1–90 days, hours to hold and estimated fees plus slippage per side. Slippage is the difference between expected and executed price.
2. Run the test and check actual coverage. Gaps and indicator warm-up can shorten it. Try fewer days if history is insufficient.
3. Compare confirmations with completed trades. The model enters at the next 15-minute open after confirmation and exits on the first stop or target, or at the time limit. It avoids overlapping trades and deducts costs on entry and exit.
4. Review individual trades, profitable percentage, compounded return and largest decline between exits. Zero completed trades gives no estimate. Change one input at a time and compare the same dates.

Set the end offset to zero for the latest closed bar. For the week before last use 7 days and an offset of 7. Their sum cannot exceed 90 days. Fees and slippage are percentages per side. Test a mode or change filters without changing live rules. Turnover and trend filters come from your saved strategy.

Stops and targets are percentage moves from entry. Zero disables either one. A gap through a threshold fills at the opening price. If both are touched within a candle, the stop wins. Simulation assumes 1× exposure and excludes liquidation and funding.

**Out-of-sample** reserves the final 30% of time. Choose your settings before looking at that result. Trades spanning the boundary are excluded. The main return covers both segments. A dash means insufficient data. Repeated tuning on the final segment makes it less useful as an independent check.

**Compare saved runs** lists your last 30 test summaries across all markets. Expand filters to inspect assumptions. Remove a row to delete it. Compare matching time periods. The curve begins at 100 and moves at trade exits. Mean return is the average net percentage. Profit factor divides gross winning returns by absolute losing returns after costs. Average win/loss compares their average sizes. Without losses the ratios are undefined.

### System health for administrators

Under **Settings**, review CPU, memory, database size and data freshness. Received traffic is the decoded public feed payload. Request, rate limit, missing history and failed Telegram alert counters cover this process lifetime. A disconnected stream can fall back to REST. Check stale market counts before relying on alerts.

## Trading walkthrough

This fictional exercise shows how to check an idea without placing a trade. The numbers are examples, not current ETH levels or recommendations.

1. Suppose a short of 0.2 ETH opened at 2,000 and price is now 2,050. Gross P/L is −10 USDT. At 2,020 it would be −4. That is a 6 USDT improvement, still a loss. Compare these columns separately.
2. Suppose resistance is 2,100. An alert at 2,100 tells you to look. A wick at 2,105 is insufficient. The hourly close must exceed 2,107 with adequate body and volume. Check the retest and 15-minute momentum next.
3. Decide in advance how much additional loss you can bear. With this short, each 10 USDT rise costs another 2 USDT before costs. Check the exchange risk controls even if Chita Trade is still Watching.
4. Compare closing and staying flat with the opposite-side simulation. A new long can lose money independently of the short. Test a fall as well as a rise. Increasing leverage to recover a prior loss increases risk.
5. Record the time, level, reason and condition that would disprove your idea. Later compare with Signal history and Backtest. A completed pattern does not guarantee a profitable outcome.

## Install Chita Trade

1. Sign in, finish the welcome prompt and open **Overview**. If your browser offers installation, choose **Install** and confirm in the browser. Choose **Maybe later** to pause reminders for a week on this browser.
2. To try again sooner, open **Settings → Install Chita Trade**. If there is no native prompt, check the browser menu for Install app or Add to Home Screen.
3. On iPhone or iPad, open Chita Trade in Safari. Tap **Share**, then **Add to Home Screen**. Enable **Open as Web App** if available and tap **Add**.
4. Launch Chita Trade from its icon. You may need to sign in again. To remove it, use the device or browser’s app removal controls. Your account stays on the server.

### When the connection drops

After the first successful online load and setup, you can reopen the guide offline. Reconnect and press **Try again** for the dashboard. The service worker saves public app files only. It never saves positions, account responses or live prices. An already open dashboard can still show the last received values marked as paused.

Installation does not enable background monitoring on your device. Browser notifications still require permission and an open app or tab. Connect Telegram to receive server alerts with Chita Trade closed.

## Version history

### 0.6.0 · Six timeframes and market scanner

- **Overview** compares 5m, 15m, 1h, 4h, daily and weekly trends. Tap an interval to see what would change the current view.
- **Price map** shows up to three support and resistance zones on each side. Tap a zone for its evidence. Adaptive mode keeps your manual prices separate and hides their inputs. Expired setups no longer show an active pullback.
- **Scenarios** compare upside, downside and sideways moves. Ten experimental strategies check momentum, trends, reversals, breakouts and range behaviour. “Why?” explains conflicts and quality scores.
- **Positions** show estimated exits, costs, loss budget, liquidation buffer, trailing references, reversal conditions and a partial exit simulator.
- **Technical** adds trend and volatility gauges, moving averages, oscillators, volume, divergence, patterns, BTC/ETH comparisons, market breadth, quote differences and order book context.
- **Chart layers** add indicators, levels, entry and liquidation, oscillator panes and pattern markers.
- **Strategy** adds horizons, styles, risk preferences and optional event notifications. New alerts start off.
- **Backtest** adds strategy comparison, later sample tests, simulated drawdowns, regime breakdowns and a forward paper journal.
- **Dashboard** adds a sortable market scanner. Shared calculations and cached closed candles limit server work. All tools remain read-only.
- **Help** keeps this history. The introduction appears once per account after dismissal. See the next chapter for examples and limitations.

### 0.5.0 · Multi-market workspace

Separate market settings and positions, favorites, portfolio, inbox, saved backtests, bilingual guides, mobile layout, installation and optional Persian numerals.

## Using the six-timeframe analysis

### Start with a question

In Overview choose how long you intend to hold. A 5m rise during a 4h decline can be a short bounce. Check 1d and 1w before assuming the decline has ended. The weekly view combines seven complete daily sessions beginning Monday in Tehran. Missing periods and long moving averages with insufficient history show a dash. Market summaries and the original breakout card below the new analysis still use 1h and 15m.

### Read a scenario

For example, if the displayed trigger is 105, a high of 106 followed by a close of 104 does not activate the upside case. Check the close, target, invalidation and expiry. A target marked as estimated uses volatility when there is no suitable zone. Range scenarios last four bars. Setup windows span 4, 6, 8 or 12 bars according to style. The view refreshes each close. The journal tracks the first outstanding reference independently. The price map is anchored to that interval’s close. Distance uses the current sample. Strength counts reactions, volume and overlapping types of evidence. A new live price can already have crossed a zone.

### Choose filters

In Strategy open Analysis and alerts. Automatic selects a style per interval. Scalp emphasizes minutes, Intraday hours, Swing days and Long horizon weeks. Conservative adds ten points to the required score. Aggressive subtracts five and permits volatility spikes. Select the intervals used for agreement and paper monitoring. Select strategies and optionally allow countertrend setups. These controls affect the experimental analysis separately from the original breakout rules. Save changes. A change to analysis settings cancels pending journal entries. Additional notifications apply only to monitored pairs. Existing delivery, mute and cooldown rules apply.

### Interpret the evidence

Trend following checks directional persistence. Pullback checks a return across EMA20. Retest checks a prior channel break and lower volume. Momentum and compression breakouts check volume and range. Mean reversion checks a return inside the bands. Range and rejection patterns check proximity to pivots. A failed break checks a sweep and recovery. Divergence compares recent swing prices and RSI. Quality combines structure and agreement (20 each), trend and volume (15 each), momentum, zone quality and reward relative to risk (10 each). No score predicts a win rate. Price patterns including gaps, blocks, shoulders and flags are heuristic candidates. The profile allocates candle volume to typical prices, not individual trades. Correlation uses up to 60 matched log returns. The book is a recent sample of up to ten rows per side. These context measures are descriptive.

### Simulate an exit

Enter the full position size, fee per side, total accrued costs and an optional loss budget in quote currency. Enter the opening time in the device time zone. Tap an exit or move the price slider and choose a fraction. The simulator allocates costs proportionally. Return uses the corresponding share of margin. The trailing reference uses the best available extreme since entry within loaded history, or current price without an entry time. Stops are reference levels only. Check liquidation at the exchange. A reversal requires a separate opposite setup. It cannot guarantee recovery.

### Compare and monitor

Backtest runs the original test and a separate comparison over at most 300 recent available bars. The comparison enters at the next open, uses structural stops and targets, rounds holding time up to bars and deducts fees, slippage and daily cost. The original test uses its own exit fields. Individual patterns are measured separately from the combined filters. The last 20% is shown separately. Three later windows select the best prior mean with at least five trades. Returns are unleveraged. Sharpe and Sortino are per trade with zero benchmark. MAE and MFE use whole candle extremes, including the exit bar. P95 estimates drawdown from 300 deterministic resamples with replacement. Small or missing samples cannot establish reliability. Journal outcomes use sampled closes and later candle extremes with stop first when ambiguous, fee estimates only, no real fills. Gaps are unscored. Up to 1,500 recent records per pair and account are retained, with 600 loaded for the summary.

### Scan markets

In Dashboard search by symbol, sort by range, absolute change, activity or spread and tap a symbol. Compare turnover within a single currency. The scanner uses shared exchange summaries approximately every ten seconds subject to queue delays. It does not calculate all indicators for every listing. Open or monitor a pair for the full analysis. On mobile, the price sits below the pair, opposite its 24-hour change. The other four metrics appear in two rows underneath.
