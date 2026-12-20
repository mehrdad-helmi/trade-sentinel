export function Skeleton({
  kind = "lines",
  label,
}: {
  kind?: "lines" | "page" | "chart";
  label: string;
}) {
  return (
    <div
      className={"skeleton skeleton-" + kind}
      role="status"
      aria-label={label}
      aria-busy="true"
    >
      <i />
      <i />
      <i />
      {kind !== "lines" && <div className="plot" />}
      {kind === "page" && (
        <>
          <i />
          <i />
          <i />
        </>
      )}
    </div>
  );
}
