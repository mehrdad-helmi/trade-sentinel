# Data flow

One Node process serves the built UI, handles API requests and Socket.IO, streams Nobitex data and runs the optional Telegram bot. Keep one writer per SQLite database and one poller per bot.

1. One shared stream serves monitored and viewed pairs. Pace REST through request(). Reconcile closed candles by symbol and timeframe. A worker caches indicators by close and runs backtests.
2. Key private state by (uid, symbol). Import legacy users.state once into ETHUSDT. Keep account preferences global. ETHUSDT, starred and saved pairs stay active after disconnect. The server persists workspace state and history, then emits localized snapshots and fresh events only to that user's sockets and linked chat.
3. React uses the session profile and socket snapshots. POST changes go through the server, which validates and saves before pushing updated state. Preserve the loading, stale and disconnected states.

The browser can close while server monitoring continues. Browser notifications require an open tab.
