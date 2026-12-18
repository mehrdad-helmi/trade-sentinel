// Guide tables use outer pipes and plain cells with optional emphasis.
export function helpTable(block: string) {
  const lines = block.split("\n");
  if (
    lines.length < 3 ||
    !lines.every((line) => line.startsWith("|") && line.endsWith("|"))
  )
    return;
  const [headers, separators, ...rows] = lines.map((line) =>
    line
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.trim()),
  );
  if (
    headers.length < 2 ||
    !separators.every((cell) => /^:?-{3,}:?$/.test(cell)) ||
    ![separators, ...rows].every((row) => row.length === headers.length)
  )
    return;
  return { headers, rows };
}
