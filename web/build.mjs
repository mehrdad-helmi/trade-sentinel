import { build } from "vite";
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";

await build({ publicDir: "web/public" });

// Pin the cache to this build, including changes to unversioned icons and HTML.
const worker = await readFile("web/sw.js", "utf8");
const revision = createHash("sha256").update(worker);
const files = [
  "index.html",
  ...(await readdir("web/public")),
  ...(await readdir("dist/assets")).map((name) => "assets/" + name),
].sort();
for (const file of files) {
  revision.update(file).update(await readFile("dist/" + file));
}
const shell = files.map((file) => "/" + file);
await writeFile(
  "dist/sw.js",
  worker
    .replace("__REVISION__", revision.digest("hex").slice(0, 16))
    .replace("__SHELL__", JSON.stringify(shell)),
);
