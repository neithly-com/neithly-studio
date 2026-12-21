// The escapes of a terminal: colours, and moves of its cursor, that a tool writes when it takes
// its output for one (turbo, vitest, pnpm). In a page they read as « [32m✓[39m ».
// oxlint-disable-next-line no-control-regex -- the escape character is what is looked for
const ESCAPES = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)|[@-_])/g;

/** A text a command wrote, without the escapes of a terminal. */
export function withoutAnsi(text: string) {
  return text.replace(ESCAPES, "");
}

/** The look a run of text takes from the escapes before it. */
export type AnsiStyle = { color?: AnsiColor; bold?: boolean; dim?: boolean };
export type AnsiColor = "red" | "green" | "yellow" | "blue" | "magenta" | "cyan" | "gray";
export type AnsiSegment = { text: string; style: AnsiStyle };

const COLORS: AnsiColor[] = ["red", "green", "yellow", "blue", "magenta", "cyan"];
// oxlint-disable-next-line no-control-regex -- the escape character is what is looked for
const SGR = /\u001b\[([0-9;]*)m/g;

/** What a list of SGR codes (`1;31`) does to a style: the colours of a terminal, bold and dim. */
function applied(style: AnsiStyle, codes: string): AnsiStyle {
  const next = { ...style };
  const list = codes === "" ? [0] : codes.split(";").map(Number);
  for (let at = 0; at < list.length; at += 1) {
    const code = list[at]!;
    // An extended colour (`38;5;n`, `38;2;r;g;b`, also 48 and 58) carries arguments that are not
    // codes of their own: they are skipped, the colour is not drawn.
    if (code === 38 || code === 48 || code === 58) {
      at += list[at + 1] === 2 ? 4 : 2;
    } else if (code === 0) {
      delete next.color;
      delete next.bold;
      delete next.dim;
    } else if (code === 1) next.bold = true;
    else if (code === 2) next.dim = true;
    else if (code === 22) {
      delete next.bold;
      delete next.dim;
    } else if (code === 39) delete next.color;
    else if (code >= 31 && code <= 36) next.color = COLORS[code - 31]!;
    else if (code >= 91 && code <= 96) next.color = COLORS[code - 91]!;
    else if (code === 90) next.color = "gray";
  }
  return next;
}

/**
 * A text a command wrote, cut where its colours change. Only the colours, bold and dim are kept:
 * the moves of a cursor and the other escapes are dropped, as `withoutAnsi` does. Linear: it reads
 * the text once.
 */
export function ansiSegments(text: string): AnsiSegment[] {
  const segments: AnsiSegment[] = [];
  let style: AnsiStyle = {};
  let at = 0;
  const push = (end: number) => {
    const piece = withoutAnsi(text.slice(at, end));
    if (piece !== "") segments.push({ text: piece, style });
  };
  for (const found of text.matchAll(SGR)) {
    push(found.index);
    style = applied(style, found[1]!);
    at = found.index + found[0].length;
  }
  push(text.length);
  return segments;
}
