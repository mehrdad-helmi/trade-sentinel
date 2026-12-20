// Isolate numeric expressions and Latin tokens in Persian strings that have no
// JSX boundaries (translations, Markdown and previously stored messages).
const number = /[+−-]?[0-9۰-۹]+(?:[,٫٬.:][0-9۰-۹]+)*[%٪×]?(?![A-Za-z_0-9])/;
const identifier = /[A-Za-z0-9_]+(?:\/[A-Za-z0-9_]+)?|Δ/;
const unit = `(?:${number.source}|${identifier.source})`;
const token = new RegExp(
  `\u2066[^\u2069]*\u2069|${unit}(?:(?:[ ]+| *[–/→] *)${unit})*`,
  "gu",
);
export function mixed(text: string) {
  if (!/[\u0600-\u06ff]/u.test(text)) return text;
  return text.replace(token, (part) =>
    part.startsWith("\u2066") ? part : "\u2066" + part + "\u2069",
  );
}
