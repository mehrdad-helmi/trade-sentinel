# Market rules

- Use completed candles for signals. The forming candle is visual only. Price and liquidation checks compare samples and can continue when a slower frame fails.
- Replay processes hourly breakouts and 15-minute retests and confirmations in close-time order. Shorts mirror longs. Test both directions, invalidation and expiry. The deadline is exclusive and starts at the breakout close.
- Keep live rules and backtests aligned. Preserve silent reconstruction after strategy edits and avoid duplicate notifications on restart. Check `evaluateUser` and `replay` before changing timing.
- Use full base asset size once for position P/L. The user supplies liquidation price. Preserve the difference between estimates, historical results and real execution.
