import { useContext } from "react";
import { useTranslation } from "react-i18next";

import { BARE_NAME, ConstantsContext } from "#src/components/organigram/constants";
import { Tooltip } from "#src/components/ui/tooltip";
import { styleOf } from "#src/lib/editor/code-tokens";
import type { FileLanguage } from "#src/lib/editor/files";
import type { Token } from "#src/lib/editor/highlight-code";
import { useHighlighter } from "#src/lib/editor/use-highlighter";
import { cn } from "#src/lib/utils";

/**
 * The text of some TypeScript in the colours of the editor, with no box of its own: plain while
 * the highlighter loads. An expression is read as one, inside parentheses, so that an object
 * (`{ id: order.id }`) is not taken for a block with a label. Its characters are those of the code,
 * one for one.
 */
export function CodeTokens({
  code,
  expression = false,
  language,
  fence,
}: {
  code: string;
  expression?: boolean;
  /** Its language; TypeScript when neither this nor `fence` says. */
  language?: FileLanguage;
  /** The name a Markdown fence gives it (```json): a text that names none stays plain. */
  fence?: string;
}) {
  const highlighter = useHighlighter();
  let lines: Token[][] | undefined;
  if (highlighter) {
    const kind =
      language ?? (fence === undefined ? "typescript" : highlighter.languageOfFence(fence));
    const read = highlighter.highlightLines(expression ? `(\n${code}\n)` : code, kind);
    lines = expression ? read.slice(1, -1) : read;
    // Tokens of another text would show what is not there.
    if (lines.map((line) => line.map((token) => token.text).join("")).join("\n") !== code) {
      lines = undefined;
    }
  }
  if (!lines) return code;
  return lines.map((line, number) => (
    <span key={number}>
      {number > 0 && "\n"}
      {line.map((token, at) => (
        <span key={at} style={styleOf(token.classes)}>
          {token.text}
        </span>
      ))}
    </span>
  ));
}

/**
 * Some TypeScript in a sentence of a schema (P10 A): a name, a value or a computation, as a pill
 * in the colours of the editor. A pill cut at the end of a line keeps its ends on both lines.
 *
 * The name of a simple constant carries its value in grey (P12 A, `RISK_REVIEW = 70`); hovered, it
 * says its comment and where it is declared, and a click goes there. A pill is in the button of
 * its row: the click is the pill's alone, and the keyboard opens the row (the Code view's F12 goes
 * to the declaration).
 */
export function CodeChip({ code, className }: { code: string; className?: string }) {
  const { t } = useTranslation("editor");
  const { constants, open } = useContext(ConstantsContext);
  const constant = BARE_NAME.test(code) ? constants.get(code) : undefined;
  const pill = cn(
    "rounded-[4px] bg-muted box-decoration-clone px-1 py-px font-mono text-foreground",
    className,
  );
  if (!constant) {
    return (
      <code className={pill}>
        <CodeTokens code={code} expression />
      </code>
    );
  }
  const where = t("code.where", {
    file: constant.path.slice(constant.path.lastIndexOf("/") + 1),
    line: constant.line,
  });
  return (
    <Tooltip content={[constant.comment, where].filter(Boolean).join(" · ")}>
      <code
        // A name and its value are read together: never cut between them.
        className={cn(
          pill,
          "whitespace-nowrap",
          open && "cursor-pointer hover:underline hover:decoration-dotted",
        )}
        onClick={
          open &&
          ((event) => {
            // The pill, not the row it is in.
            event.stopPropagation();
            open(constant);
          })
        }
      >
        <CodeTokens code={code} expression />
        <span className="text-muted-foreground"> = {constant.value}</span>
      </code>
    </Tooltip>
  );
}

/** Some TypeScript to read, in the colours of the editor. */
export function CodeText({
  code,
  expression = false,
  className,
}: {
  code: string;
  expression?: boolean;
  className?: string;
}) {
  return (
    <code
      className={cn(
        "block rounded-md bg-muted/50 px-2 py-1 font-mono text-sm break-all whitespace-pre-wrap",
        className,
      )}
    >
      <CodeTokens code={code} expression={expression} />
    </code>
  );
}

/**
 * An object or a list written on one line, one entry a line, as the formatter writes a long one:
 * `{ id: row.id, cost: input.hours * rate }` reads better entry by entry in a block than cut
 * anywhere by the width. Anything else, or one with a single entry, stays as it is.
 */
export function spreadEntries(code: string): string {
  const text = code.trim();
  const close = text.startsWith("{") ? "}" : text.startsWith("[") ? "]" : undefined;
  if (!close || !text.endsWith(close) || text.includes("\n")) return code;
  const entries: string[] = [];
  let depth = 0;
  let quote: string | undefined;
  let start = 1;
  for (let index = 1; index < text.length - 1; index += 1) {
    const char = text[index]!;
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'" || char === "`") quote = char;
    else if ("([{".includes(char)) depth += 1;
    else if (")]}".includes(char)) {
      depth -= 1;
      // The first bracket closed before the end: two objects joined, not one.
      if (depth < 0) return code;
    } else if (char === "," && depth === 0) {
      entries.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  // Brackets that do not close where the text ends: not one object, left as it is.
  if (depth !== 0 || quote) return code;
  const last = text.slice(start, -1).trim();
  if (last !== "") entries.push(last);
  if (entries.length < 2) return code;
  return `${text[0]}\n${entries.map((entry) => `  ${entry},`).join("\n")}\n${close}`;
}

/**
 * Some TypeScript in a block of its own, as an editor shows it: in its colours, an object one
 * entry a line, scrolled sideways rather than cut (feedback PDF p. 18, #524).
 */
export function CodeBlock({ code, expression = false }: { code: string; expression?: boolean }) {
  return (
    <pre className="overflow-x-auto rounded-md border bg-muted/40 px-3 py-2 font-mono text-xs leading-relaxed">
      <code>
        <CodeTokens code={expression ? spreadEntries(code) : code} expression={expression} />
      </code>
    </pre>
  );
}
