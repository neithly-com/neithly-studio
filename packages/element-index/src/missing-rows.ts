import type { MissingRow, OutlineNode } from "./types";
import { walkOutline } from "./workflow";

/**
 * Marks the conditions that read a field of a row that may be missing: `row.total` after a read
 * that goes on without a row does not compile ('row' is possibly 'null'). Said on the part, so
 * that it is seen before the checks. `run` is the body of `run`, as written.
 *
 * A name guarded anywhere in `run` (`!row`, `row &&`, `row?.`) is left alone: which branches a
 * guard covers is the compiler's to say, and a false mark would be worse than none.
 */
export function markMissingRows(outline: OutlineNode[], written: string): void {
  const run = unquoted(written);
  const reads = new Map<string, { read: number; table: string }>();
  walkOutline(outline, (node) => {
    if (node.kind !== "step" || node.database?.operation !== "read" || node.database.noRow) return;
    const call = new RegExp(`\\bconst (\\w+) = await this\\.${node.key}\\(`).exec(run);
    if (!call?.[1]) return;
    const { tableName, table } = node.database;
    reads.set(call[1], { read: node.at.from, table: tableName ?? table.local });
  });
  for (const name of reads.keys()) {
    if (isGuarded(name, run)) reads.delete(name);
  }
  const missing = (written: string): MissingRow | undefined => {
    const code = unquoted(written);
    for (const [name, step] of reads) {
      if (new RegExp(`(?<![.\\w])${name}\\.\\w`).test(code)) return { name, ...step };
    }
    return undefined;
  };
  walkOutline(outline, (node) => {
    const code =
      node.kind === "if"
        ? node.condition
        : node.kind === "switch"
          ? node.subject
          : node.kind === "for"
            ? node.while
            : undefined;
    const found = code === undefined ? undefined : missing(code);
    if (found && (node.kind === "if" || node.kind === "switch" || node.kind === "for")) {
      node.missing = found;
    }
  });
}

/** Code without what its quoted texts say: `"order.paid"` reads no row. A template is kept. */
const unquoted = (code: string) => code.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');

const isGuarded = (name: string, run: string) =>
  new RegExp(
    `(?<![.\\w])(?:${name}\\s*(?:\\?\\.|\\?\\?|&&|\\|\\||[!=]==?)|if \\(${name}\\))|(?:!|&&|\\|\\|)\\s*${name}(?![.\\w])`,
  ).test(run);
