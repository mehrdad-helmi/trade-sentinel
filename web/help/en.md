# Trade Sentinel

## What Sentinel does

Trade Sentinel watches **ETH/USDT on Nobitex**. The price tells you how many USDT one ETH costs. Sentinel reads public candles. It cannot see your exchange account, place orders, close a position or protect it from liquidation.

### Your first five minutes

1. Open **Overview** and check Live and the Tehran timestamp. Read the short explanation, then compare the long and short setups.
2. Open **Settings** to review the two price levels, enter a position if you have one and save your alerts. You can use every market tool without a position.
3. Use **Technical** for the underlying numbers and **Backtest** to replay your saved rules. Return here through **Help** at any time.

### Your account

Choose English or Persian before creating an account. Enter your display name, username and password. Sign in later with the last two. Your saved language returns on login. Change it in the header or Settings to update the interface and future alerts.

The moon or sun changes the theme for this browser. Check the name in the header before entering private figures. Log out on shared devices. Server monitoring continues while you are signed out.

## Read the market

The server checks for new data about ten seconds after each cycle. **Live** means recent data is arriving. **Paused** means the display may be stale. Compare the timestamp with the exchange before relying on a number. The connection retries automatically.

1. Choose **5m, 15m, 1h, 4h or 1d**. Each candle covers that length of time. Start with 4h or 1d for context, then check 1h and 15m for the setup.
2. Hover or tap a candle. O and C are the opening and closing prices. H and L show its highest and lowest prices. Vol is the amount traded in ETH. The thin wicks show the extremes and the thick body connects open and close.
3. Turn off **Live candle** to hide the unfinished bar. The headline uses the latest five-minute sample. The last close and indicators use completed bars, so they can differ.
4. Switch **Long** or **Short** in the setup monitor. The dashed line and percentage change to the selected resistance or support. Both directions keep running.

### Where price has turned

Support is an area where earlier declines stalled. Resistance is where advances stalled. Sentinel groups nearby hourly highs and lows from the last 160 bars. More pivots mean more past turns, with no guarantee of another. Up to three areas on each side update as the market moves.

## Set levels and follow a setup

In **Settings**, enter resistance above support and save. New accounts start with nearby hourly turning points, or a 2% offset where none is found. Your saved levels stay fixed. Review them when the automatic areas move. Editing strategy rules rebuilds recent history silently.

1. **Watching** waits for a new hourly close more than about 0.33% above resistance for a long or below support for a short. A wick alone does not count.
2. **Breakout** requires a candle in that direction. Default minimum volume is 1.5 times the previous 20 bars’ average. Minimum body is 60% of the high-to-low range. Raising either filter reduces qualifying moves.
3. **Retest** means a later 15-minute candle revisited the band within about 0.33% of the level on lower volume. A close through the wrong edge resets this step.
4. **Confirmed** requires a higher low then a push above the intervening high for longs, or a lower high then a break below the intervening low for shorts. The close must pass the trigger with rising volume and the momentum checks.

### When the idea stops applying

**Invalidated** means an hourly close crossed about 0.67% past the level the other way. **Expired** means the pending setup ran out of time. Change Hours to confirm in Settings. The default is 12 hours. A confirmation can stay visible long after it happened. Check its time and the latest bars. Green ticks show individual conditions, and the sequence still matters.

## Track a position and compare exits

A **long** gains when price rises. A **short** gains when it falls. Margin is the collateral you commit. Leverage increases exposure for a given margin and magnifies both gains and losses.

1. In **Settings**, enable position monitoring. Copy direction, entry price, full ETH size, margin in USDT, leverage and liquidation price from the exchange. Use the full size once. The exchange has already applied leverage.
2. Save and return to **Overview**. Gross profit or loss for a long equals (current price − entry) × size. Reverse the sign for a short. Fees and financing can change the final amount.
3. Open the exit comparison. Compare closing now, recent turning points, entry before costs, the opposite trigger and the warning boundary. Read the change versus now, estimated margin left and distance to liquidation. These are scenarios. No order is sent.
4. After changing the position, update every affected field. After closing, clear the monitoring checkbox and save. Earlier alerts remain in history.

### Simulate switching direction

Enter new margin, leverage, a future price and optionally the new liquidation price. The calculator assumes closing now and opening the opposite side at the current quote. Combined P/L includes the old result. Try an adverse price too. Without a valid new liquidation price, the calculator cannot check that boundary. Staying flat means no new exposure.

## Alerts and Telegram

1. In **Settings**, enter up to 20 prices separated by commas. Save. A crossing in either direction between successive samples can trigger a notice. Remove a price and save to stop tracking it.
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

1. Save your levels and filters. In **Backtest** choose long or short, 3, 7 or 14 days, hours to hold and estimated fees plus slippage per side. Slippage is the difference between expected and executed price.
2. Run the test and check actual coverage. Gaps and indicator warm-up can shorten it. Try fewer days if history is insufficient.
3. Compare confirmations with completed trades. The model enters at the next 15-minute open after confirmation and exits after the holding period. It avoids overlapping trades and deducts costs on entry and exit.
4. Review individual trades, profitable percentage, compounded return and largest decline between exits. Zero completed trades gives no estimate. Change one input at a time and compare the same dates.

The simulation uses 1× exposure. It misses losses inside a trade, liquidation, stops and financing. A small sample or levels chosen after seeing the results can be misleading.

## Trading walkthrough

This fictional exercise shows how to check an idea without placing a trade. The numbers are examples, not current ETH levels or recommendations.

1. Suppose a short of 0.2 ETH opened at 2,000 and price is now 2,050. Gross P/L is −10 USDT. At 2,020 it would be −4. That is a 6 USDT improvement, still a loss. Compare these columns separately.
2. Suppose resistance is 2,100. An alert at 2,100 tells you to look. A wick at 2,105 is insufficient. The hourly close must exceed 2,107 with adequate body and volume. Check the retest and 15-minute momentum next.
3. Decide in advance how much additional loss you can bear. With this short, each 10 USDT rise costs another 2 USDT before costs. Check the exchange risk controls even if Sentinel is still Watching.
4. Compare closing and staying flat with the opposite-side simulation. A new long can lose money independently of the short. Test a fall as well as a rise. Increasing leverage to recover a prior loss increases risk.
5. Record the time, level, reason and condition that would disprove your idea. Later compare with Signal history and Backtest. A completed pattern does not guarantee a profitable outcome.
