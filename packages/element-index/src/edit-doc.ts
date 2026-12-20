import { edited } from "./edit-module";
import { indentOf, linesOf, refuse, statementOf, type Writer } from "./edit-writer";
import { say } from "./say";

// The documentation of a step (#515): the `//` comment lines just above its statement, which the
// code keeps and the editor reads and writes, so that the Code view and the drawer agree.

/** The line the statement of a part starts on, and the comment lines above it, as they stand. */
function placeOf(writer: Writer, at: number) {
  const { node } = writer.part(at);
  if (node.kind === "code") refuse(say("block.inCodeView"));
  const statement = statementOf(writer, at, node);
  const own = writer.lineAt(statement.from);
  const lines = linesOf(writer, statement);
  // Only the comments above the statement: `linesOf` starts at the first of them.
  const from = lines?.from ?? own.from;
  return {
    from,
    to: own.from,
    indent: indentOf(own.text),
    text: writer.text.slice(from, own.from),
  };
}

/** What the comment lines say, without their `//` and the space after it. */
const lineText = (line: string) => line.trim().replace(/^\/\/ ?/, "");

/** The documentation of the part at `at`, from the comment above it; undefined when it has none. */
export function stepDocOf(path: string, text: string, at: number): string | undefined {
  const [, doc] = edited(path, text, (writer) => {
    const found = placeOf(writer, at);
    const lines = found.text
      .split("\n")
      .filter((line) => line.trim().startsWith("//"))
      .map(lineText);
    return lines.length === 0 ? undefined : lines.join("\n");
  });
  return doc;
}

/**
 * The documentation of the part at `at` written as `//` lines above its statement, at its
 * indentation; the comments there replaced, or taken off when `doc` is empty.
 */
export function setStepDoc(writer: Writer, at: number, doc: string | undefined) {
  const found = placeOf(writer, at);
  const lines = (doc ?? "").split("\n").map((line) => line.trimEnd());
  while (lines.at(-1) === "") lines.pop();
  const written = lines
    .map((line) => `${found.indent}//${line === "" ? "" : ` ${line}`}\n`)
    .join("");
  if (found.text === written) return;
  writer.change(found.from, found.to, written);
}
