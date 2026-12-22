# 0.6.0 delivery checklist

Read-only staging. No execution, deployment or credentials. Verify in both languages and both themes.

1. Six closed horizons, weekly aggregation, adaptive manual-field isolation, warm-up and locked setups.
2. EMA 9/20/50/100/200, SMA 50/200, VWMA, HMA, Supertrend, Ichimoku, RSI, Stoch RSI, MACD, ADX/DMI, CCI, Williams, ROC, MFI, ordinary and hidden divergence, ATR percentile, Bollinger width, Keltner, Donchian, historical volatility, RVOL, OBV, CMF, VWAP, anchored VWAP, profile, volume spikes, spread and book balance.
3. Swing structure, breaks, character change, traps, sweeps, role reversal, supply/demand, double turns, shoulders, triangles, flags, channels, engulfing, hammer, experimental blocks/gaps.
4. Three clustered zones per side with evidence, distance and strength. D/W/M pivots, extrema, Fibonacci, trend lines, volume and round prices.
5. Trend strength, range, compression, expansion, transition, extreme volatility and liquidity independently.
6. Trend, retest, pullback, reversion, range, momentum, expansion, failed break, divergence and rejection. Abstention, styles and risk settings.
7. Evidence, conflicts, risk, quality, no invented probabilities.
8. Upside, downside, sideways conditions, targets, invalidation, timeouts, last visit.
9. Position health, entry/exit, three horizons of risk, partial exits, reversal, break-even, costs.
10. Simulator, loss budget, liquidation distance, stops, shocks, trailing reference.
11. BTC/ETH correlation, relative strength, breadth and quote comparison.
12. Simple and technical views, chart layers/oscillators, bilingual help, release dialog and version history.
13. Change-only alerts, per-user controls, cooldown and existing delivery policy.
14. Baseline comparison, walk-forward, holdout, costs, excursions, performance metrics, Monte Carlo, forward paper journal.
15. Worker, bounded storage, caching, benchmarks and regression tests.
16. Phase 5 last: shared catalog scanner, paced data, pair drill-down.

## Verification

Run `node scripts/bench.ts` for the synthetic shared analysis workload (20 symbols, 360 bars per native interval, two sets of decisions per symbol). One local Node 24 run measured 2327 ms cold, 11 ms cached, 322 ms at the five-minute rollover, up to 249 MiB process RSS. Excludes HTTP, database I/O, initial strategy replay and concurrent backtests. Measure again on the VPS before planning capacity.

For a new release, bump package.json and src/lens.ts together. Prepend the same version heading and bullets to the change history chapter in both Markdown guides. The first entry supplies the modal. Dismissal is keyed to the authenticated account and release.
