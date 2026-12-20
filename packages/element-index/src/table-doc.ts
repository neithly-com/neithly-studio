// The display name and the documentation of a table and of each of its columns (#531): the `//`
// lines just above its declaration, which the code keeps and the editor reads and writes. A line
// `@name Invoice number` is the display name; the other lines are the documentation.

const NAME = /^@name\s+(.*)$/;

/** The comment lines right above the line that `offset` is on: where they start, and what. */
export function docAbove(text: string, offset: number) {
  const target = text.lastIndexOf("\n", offset - 1) + 1;
  let from = target;
  const lines: string[] = [];
  while (from > 0) {
    const start = text.lastIndexOf("\n", from - 2) + 1;
    const line = text.slice(start, from - 1);
    if (!line.trim().startsWith("//")) break;
    lines.unshift(
      line
        .trim()
        .replace(/^\/\/ ?/, "")
        .trimEnd(),
    );
    from = start;
  }
  return { from, to: target, lines };
}

/** What the lines say: the display name, and the documentation. */
export function docOf(lines: readonly string[]): { label?: string; doc?: string } {
  let label: string | undefined;
  const rest: string[] = [];
  for (const line of lines) {
    const name = NAME.exec(line);
    if (name && label === undefined) label = name[1]?.trim() || undefined;
    else rest.push(line);
  }
  const doc = rest.join("\n").trim();
  return { ...(label === undefined ? {} : { label }), ...(doc === "" ? {} : { doc }) };
}

/** The lines to write above a declaration at `indent`; none when there is neither. */
export function docLines(indent: string, label: string | undefined, doc: string | undefined) {
  const text = (doc ?? "").trim();
  const lines = [
    ...(label?.trim() ? [`@name ${label.trim().replace(/\s+/g, " ")}`] : []),
    ...(text === "" ? [] : text.split("\n")),
  ];
  return lines
    .map((line) => `${indent}//${line.trimEnd() === "" ? "" : ` ${line.trimEnd()}`}\n`)
    .join("");
}
