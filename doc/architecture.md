# Data flow

One Node process serves the built UI, handles API requests and Socket.IO, polls Nobitex and runs the optional Telegram bot. Keep one writer per SQLite database and one poller per bot.

1. The server fetches public candles once per cycle. It shares indicators, zones and the local candle archive across accounts.
2. Each account evaluates its own saved rules. The server persists workspace state and history, then emits localized snapshots and fresh events only to that user's sockets and linked chat.
3. React uses the session profile and socket snapshots. POST changes go through the server, which validates and saves before pushing updated state. Preserve the loading, stale and disconnected states.

The browser can close while server monitoring continues. Browser notifications require an open tab.
