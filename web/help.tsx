import { mixed } from "./bidi";
import { helpTable } from "./helpTable";
import { useEffect, useRef, useState } from "react";
import { BookOpen } from "lucide-react";
import { post, useCopy } from "./account";
import en from "./help/en.md?raw";
import fa from "./help/fa.md?raw";

export function Welcome({ open }: { open: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useCopy();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function choose(read: boolean) {
    ref.current?.close();
    if (read) open();
    // Never block the dashboard. If saving fails, offer the guide on the next visit.
    void post("help-seen").catch(() => {});
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="welcome"
      onCancel={(e) => {
        e.preventDefault();
        void choose(false);
      }}
    >
      <BookOpen size={28} />
      <h2 id="welcome">{t("help.title")}</h2>
      <p>{t("help.intro")}</p>
      <footer>
        <button onClick={() => choose(false)}>{t("help.skip")}</button>
        <button className="primary" onClick={() => choose(true)}>
          {t("help.open")}
        </button>
      </footer>
    </dialog>
  );
}

// Only the Markdown constructs used in the bundled guides. All text is escaped by React.
function inline(line: string) {
  return line
    .split(/\*\*(.*?)\*\*/g)
    .map((text, i) =>
      i % 2 ? <strong key={i}>{mixed(text)}</strong> : mixed(text),
    );
}
function block(text: string, key: number) {
  if (text.startsWith("### ")) return <h3 key={key}>{text.slice(4)}</h3>;
  const table = text.startsWith("|") && helpTable(text);
  if (table)
    return (
      <table className="guide-table" key={key}>
        <thead>
          <tr>
            {table.headers.map((cell, i) => (
              <th key={i} scope="col">
                {inline(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map(([label, ...cells], i) => (
            <tr key={i}>
              <th scope="row">{inline(label)}</th>
              {cells.map((cell, j) => (
                <td key={j}>{inline(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  const marker = /^(?:- |\d+\. )/;
  if (marker.test(text)) {
    const List = text.startsWith("- ") ? "ul" : "ol";
    return (
      <List key={key}>
        {text.split("\n").map((line, i) => (
          <li key={i}>{inline(line.replace(marker, ""))}</li>
        ))}
      </List>
    );
  }
  return <p key={key}>{inline(text)}</p>;
}
function chapters(md: string) {
  return md
    .trim()
    .replaceAll("\r", "")
    .split(/^## /m)
    .slice(1)
    .map((chapter) => {
      const [title, ...blocks] = chapter.trim().split(/\n{2,}/);
      return { title, blocks };
    });
}
const guides = { en: chapters(en), fa: chapters(fa) };
export function Help() {
  const { lang, t } = useCopy(),
    topics = guides[lang];
  const [index, set] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  function select(i: number) {
    set(i);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "start" });
    });
  }
  const topic = topics[index];
  return (
    <div className="guide">
      <article className="contents">
        <h3>
          <BookOpen size={18} />
          {t("help.contents")}
        </h3>
        {topics.map(({ title }, i) => (
          <button
            key={i}
            aria-current={index === i ? "step" : undefined}
            className={index === i ? "selected" : ""}
            onClick={() => select(i)}
          >
            <span>{i + 1}</span>
            {title}
          </button>
        ))}
      </article>
      <article className="chapter">
        <h1 tabIndex={-1} ref={heading}>
          {topic.title}
        </h1>
        {topic.blocks.map(block)}
        <footer>
          <button disabled={!index} onClick={() => select(index - 1)}>
            {t("help.previous")}
          </button>
          <small>
            {index + 1} / {topics.length}
          </small>
          <button
            disabled={index === topics.length - 1}
            onClick={() => select(index + 1)}
          >
            {t("help.next")}
          </button>
        </footer>
      </article>
    </div>
  );
}

export function Release() {
  const { lang, t } = useCopy();
  const ref = useRef<HTMLDialogElement>(null);
  const [failed, fail] = useState(false);
  const topic = guides[lang].find((c) => c.title === t("lens.changes"))!;
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const nextVersion = topic.blocks.findIndex(
    (x, i) => i > 0 && x.startsWith("### "),
  );
  async function close() {
    try {
      await post("release");
      ref.current?.close();
    } catch {
      if (failed) ref.current?.close();
      else fail(true);
    }
  }
  return (
    <dialog
      className="release"
      aria-labelledby="release-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        void close();
      }}
    >
      <h2 id="release-title">{t("lens.new")}</h2>
      <div className="release-body">
        {topic.blocks
          .slice(0, nextVersion < 0 ? undefined : nextVersion)
          .map(block)}
      </div>
      {failed && <p className="bad">{t("account.requestFailedPleaseRetry")}</p>}
      <footer>
        <span>
          {t("page.Help")} · {t("lens.changes")}
        </span>
        <button className="primary" onClick={close}>
          {t("lens.close")}
        </button>
      </footer>
    </dialog>
  );
}
