# Market rules

- Use completed candles for signals. The forming candle is visual only. Price and liquidation checks compare samples and can continue when a slower frame fails.
- Replay processes hourly breakouts and 15-minute retests and confirmations in close-time order. Shorts mirror longs. Test both directions, invalidation and expiry. The deadline is exclusive and starts at the breakout close.
- Keep live rules and backtests aligned. Preserve silent reconstruction after strategy edits and avoid duplicate notifications on restart. Check `evaluateUser` and `replay` before changing timing.
- Use full base asset size once for position P/L. The user supplies liquidation price. Preserve the difference between estimates, historical results and real execution.
- Derive adaptive levels and true range from prior hourly bars only. Freeze thresholds on breakout. Both modes use the same replay for monitoring and tests. Holdout splits use time, exclude boundary-spanning trades and never tune the strategy.
- Allow one position per user and pair. Keep currencies separate and suppress total P/L when a quote is stale. Persist the inbox event before checking mute, quiet hours or cooldown.
