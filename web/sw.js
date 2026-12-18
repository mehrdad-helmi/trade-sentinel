// web/build.mjs injects the public file list. Never cache API or socket traffic.
const prefix = "chita-trade-shell-";
const version = prefix + "__REVISION__";
const files = new Set(__SHELL__);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(version)
      .then((cache) =>
        cache.addAll(
          [...files].map(
            (path) =>
              new Request(path, { cache: "reload", credentials: "omit" }),
          ),
        ),
      ),
  );
});

// Let existing tabs finish with their own version before retiring it.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(prefix) && name !== version)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    request.mode === "navigate" &&
    ([
      "/",
      "/index.html",
      "/dashboard",
      "/help",
      "/settings",
      "/notifications",
    ].includes(url.pathname) ||
      /^\/market\/[A-Z0-9_]+(?:\/[a-z]+)?$/.test(url.pathname))
  ) {
    event.respondWith(
      fetch(request).catch(
        async () =>
          (await caches.match("/index.html", { cacheName: version })) ??
          Response.error(),
      ),
    );
    return;
  }
  if (url.search || !files.has(url.pathname) || url.pathname === "/index.html")
    return;
  event.respondWith(
    caches
      .match(request, { cacheName: version })
      .then((hit) => hit ?? fetch(request)),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const path = event.notification.data;
      if (
        typeof path === "string" &&
        /^\/(dashboard|market\/[A-Z0-9_]+)$/.test(path)
      )
        return self.clients.openWindow(path);
      const windows = await self.clients.matchAll({ type: "window" });
      const app = windows.find(
        (client) => new URL(client.url).origin === self.location.origin,
      );
      return app ? app.focus() : self.clients.openWindow("/");
    })(),
  );
});
