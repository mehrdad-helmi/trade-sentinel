import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { it, expect, vi } from "vitest";

const web = (path: string) =>
  readFileSync(new URL("../web/" + path, import.meta.url));
it("ships standalone launcher icons with the advertised pixel sizes", () => {
  const manifest = JSON.parse(web("public/manifest.webmanifest").toString());
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/");
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sizes: "192x192", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
    ]),
  );
  for (const icon of manifest.icons) {
    const data = web("public" + icon.src);
    expect(data.toString("ascii", 1, 4)).toBe("PNG");
    expect(data.readUInt32BE(16) + "x" + data.readUInt32BE(20)).toBe(
      icon.sizes,
    );
  }
});

it("only intercepts known public assets and falls back to the shell for offline navigation", async () => {
  const origin = "https://sentinel.test";
  const match = vi.fn(async () => "cached");
  const fetch = vi.fn(async () => {
    throw Error("offline");
  });
  const handlers: Record<string, (e: unknown) => void> = {};
  runInNewContext(web("sw.js").toString(), {
    URL,
    fetch,
    caches: { match },
    __SHELL__: ["/index.html", "/icon-192.png"],
    self: {
      location: { origin },
      addEventListener: (name: string, handler: (typeof handlers)[string]) => {
        handlers[name] = handler;
      },
    },
  });
  function request(path: string, mode = "cors", method = "GET") {
    let result: Promise<string> | undefined;
    handlers.fetch({
      request: { url: new URL(path, origin).href, method, mode },
      respondWith: (response: Promise<string>) => {
        result = response;
      },
    });
    return result;
  }
  for (const path of [
    "/api/me",
    "/api/status",
    "/socket.io/?transport=polling",
    "/healthz",
    "/icon-192.png?token=x",
    "https://other.test/icon-192.png",
  ]) {
    expect(request(path)).toBeUndefined();
    expect(request(path, "navigate")).toBeUndefined();
  }
  expect(request("/", "navigate", "POST")).toBeUndefined();
  expect(match).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  expect(await request("/icon-192.png")).toBe("cached");
  expect(fetch).not.toHaveBeenCalled();
  expect(await request("/", "navigate")).toBe("cached");
  expect(fetch).toHaveBeenCalledOnce();
  expect(match).toHaveBeenLastCalledWith(
    "/index.html",
    expect.objectContaining({
      cacheName: expect.stringMatching(/^trade-sentinel-shell-/),
    }),
  );
});
