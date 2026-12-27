/**
 * The code of an extension as the tool reads it without running it: its tokens, the same whatever its
 * formatter, and what is between two brackets.
 */

/**
 * What code is made of; spaces and comments, matched first, are left out. No part is ever tried
 * twice: a comment, a string or a pattern left open goes to the end of its line or of the file,
 * rather than have each of its characters look for that end again.
 */
const TOKEN =
  /\s+|\/\/.*|\/\*(?:[^]*?\*\/|[^]*)|"(?:\\[^]|[^"\\\n])*"?|'(?:\\[^]|[^'\\\n])*'?|`(?:\\[^]|[^`\\])*`?|(?<=(?:[(,=>:[!&|?{};]|\breturn)\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]?|[^/\\\n[])+(?:\/[a-z]*)?|[\p{ID_Continue}$]+|=>|[^]/gu;

/** What says nothing: spaces and comments. A comment left open hides the code after it: it stays. */
const SILENT = /^(?:\s|\/\/|\/\*[^]*\*\/$)/;

/** A string between double quotes, whatever the quotes the formatter of a project prefers. */
function sameQuotes(token: string) {
  if (!/^'[^]*'$/.test(token)) return token;
  return JSON.stringify(token.slice(1, -1).replace(/\\'/g, "'"));
}

/** A token and where it is in the code. */
export type PlacedToken = { token: string; from: number; to: number };

/** The tokens of a code and their places: no space, no comment, no comma nor `;` at an end. */
export function placedTokens(text: string): PlacedToken[] {
  // One pass, and nothing is made for a space: they are a good part of what is matched.
  const tokens: PlacedToken[] = [];
  for (const { 0: raw, index } of text.matchAll(TOKEN)) {
    if (raw === ";" || SILENT.test(raw)) continue;
    if (/^[)\]}]$/.test(raw) && tokens.at(-1)?.token === ",") tokens.pop();
    tokens.push({ token: sameQuotes(raw), from: index, to: index + raw.length });
  }
  return tokens;
}

/** The same without their places: what two codes are compared by, whatever their formatter. */
export const tokensOf = (text: string) => placedTokens(text).map(({ token }) => token);

/** The value of a string written alone: none for a template with a value in it, or any other code. */
export function stringOf(tokens: readonly string[] | undefined) {
  const [token, ...more] = tokens ?? [];
  if (token === undefined || more.length > 0 || !token.startsWith('"')) return undefined;
  try {
    const text: unknown = JSON.parse(token);
    return typeof text === "string" ? text : undefined;
  } catch {
    return undefined;
  }
}

/** The file that `file` imports from `from`, by its path in the package: `./paid.event` is `src/paid.event.ts`. */
export function importedFile(file: string, from: string) {
  const path = file.split("/").slice(0, -1);
  for (const part of from.split("/")) {
    if (part === "..") path.pop();
    else if (part !== ".") path.push(part);
  }
  return `${path.join("/").replace(/\.ts$/, "")}.ts`;
}

/** What is between the bracket at `open` and its own closing one, cut at its commas. */
export function partsIn(tokens: readonly string[], open: number) {
  let part: string[] = [];
  const parts = [part];
  let depth = 0;
  for (let index = open; ; index += 1) {
    const token = tokens[index];
    if (token === undefined) return undefined;
    if (/^[)\]}]$/.test(token)) depth -= 1;
    if (depth === 0 && index > open) {
      return { parts: parts.length === 1 && part.length === 0 ? [] : parts, end: index };
    }
    if (token === "," && depth === 1) {
      part = [];
      parts.push(part);
    } else if (depth > 0) part.push(token);
    if (/^[([{]$/.test(token)) depth += 1;
  }
}

/** Where the bracket at `open` closes, and the commas that cut what is in it. */
export type Bracket = { end: number; commas: number[] };

/** Every bracket that closes, by the index it opens at: one pass, however deep they nest. */
export function bracketsOf(tokens: readonly string[]) {
  const found = new Map<number, Bracket>();
  const open: { at: number; commas: number[] }[] = [];
  for (const [index, token] of tokens.entries()) {
    if (/^[([{]$/.test(token)) open.push({ at: index, commas: [] });
    else if (token === ",") open.at(-1)?.commas.push(index);
    else if (/^[)\]}]$/.test(token)) {
      const last = open.pop();
      if (last) found.set(last.at, { end: index, commas: last.commas });
    }
  }
  return found;
}

/** What is wrong with the size of a file, `what` it is the file of: past `maxKb`, it is not read. */
export const sizeProblem = (file: string, text: string, maxKb: number, what: string) =>
  new TextEncoder().encode(text).length > maxKb * 1024
    ? `${file}: it is larger than ${maxKb} KB, the most the file of ${what} may be`
    : undefined;

/**
 * The names a file imports, each with where it comes from: `z` is `zod#z`. An `import "./file"`, an
 * `import(…)` and an `import.meta` bring no name: they stay in the rest.
 */
export function importsOf(tokens: readonly string[]) {
  const names = new Map<string, string>();
  const rest: string[] = [];
  let from = -1;
  for (let index = 0; ; index += 1) {
    const token = tokens[index];
    if (token === undefined) return { names, rest };
    // Looked for once per `from`, not once per token: an event may have none.
    if (from < index) from = tokens.indexOf("from", index);
    if (from < 0) return { names, rest: [...rest, ...tokens.slice(index)] };
    if (token !== "import" || /^["'`(.]/.test(tokens[index + 1] ?? "")) {
      rest.push(token);
      continue;
    }
    const source = tokens[from + 1] ?? "";
    const words = tokens.slice(index + 1, from).filter((token) => !/^[{}]$/.test(token));
    for (const said of words.join(" ").split(",")) {
      const [name = "", local = name] = said
        .replace(/\btype /, "")
        .trim()
        .split(" as ");
      if (name !== "") names.set(local, `${source}#${name}`);
    }
    index = from + 1;
  }
}

/**
 * Whether a file takes the module `from` in a way that hides what it uses of it: whole
 * (`import * as sdk`, `import("…")`, `require("…")`), or to hand one of `names` on to another file.
 */
export function takenOtherwise(tokens: readonly string[], from: RegExp, names: readonly string[]) {
  return tokens.some((token, index) => {
    if (!from.test(token)) return false;
    const [two, one] = [tokens[index - 2], tokens[index - 1]];
    if (one === "(") return two === "import" || two === "require";
    if (one !== "from") return false;
    // `* as sdk from`, `export * from`.
    if (two === "*" || tokens[index - 4] === "*") return true;
    const open = tokens.lastIndexOf("{", index);
    const handed = tokens.slice(open, index);
    return tokens[open - 1] === "export" && names.some((name) => handed.includes(name));
  });
}

/** The fields of an object written as `{ orderId: z.string() }`; none when it is written otherwise. */
export function fieldsOf(content: readonly string[]) {
  if (content[0] !== "{") return undefined;
  const object = partsIn(content, 0);
  if (!object || object.end !== content.length - 1) return undefined;
  const fields = new Map<string, readonly string[]>();
  for (const part of object.parts) {
    const [key = "", colon, ...value] = part;
    // A name written with an escape is not the one it reads as.
    if (colon !== ":" || value.length === 0 || !/^["\w$][^\\]*$/.test(key)) return undefined;
    fields.set(key.replace(/^"(.*)"$/, "$1"), value);
  }
  return fields;
}
