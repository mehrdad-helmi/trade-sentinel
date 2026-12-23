import { build } from "vite";
await build({
  root: "houston",
  publicDir: false,
  build: { outDir: "../dist-houston", emptyOutDir: true },
});
