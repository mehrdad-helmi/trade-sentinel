export function Line({
  values,
  big = false,
}: {
  values: number[];
  big?: boolean;
}) {
  if (values.length < 2) return null;
  const low = Math.min(...values),
    range = Math.max(...values) - low;
  return (
    <svg
      className={big ? "curve" : "spark"}
      viewBox="0 0 160 42"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline
        vectorEffect="non-scaling-stroke"
        fill="none"
        stroke={values.at(-1)! >= values[0] ? "var(--good)" : "var(--bad)"}
        strokeWidth={2}
        points={values
          .map((v, i) =>
            [
              (i * 160) / (values.length - 1),
              range ? 39 - (36 * (v - low)) / range : 21,
            ].join(","),
          )
          .join(" ")}
      />
    </svg>
  );
}
