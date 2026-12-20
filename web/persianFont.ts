// The licensed webfont lives in the operator's data volume, outside the public build.
let pending: Promise<boolean> | undefined;
export const persianFamily = "IRANYekanX FaNum";
export function loadPersianFont() {
  return (pending ??= (async () => {
    try {
      const file = await fetch("/fonts/IRANYekanXVFaNumVF.woff2");
      if (
        file.status !== 200 ||
        !file.headers.get("content-type")?.startsWith("font/woff2")
      )
        return false;
      const face = new FontFace(persianFamily, await file.arrayBuffer(), {
        weight: "100 1000",
        style: "normal",
      });
      document.fonts.add(await face.load());
      return true;
    } catch {
      // The bundled fallback also supports the offline guide.
      return false;
    }
  })());
}
