/**
 * What a file exports by default as a call of the SDK, `event("…", …)` or `service("…", …)`, read
 * from its text without running it, and whether a release changes the fields it says: others count
 * on them, so they only ever gain optional ones.
 */

import { fieldsOf, importsOf, partsIn, stringOf, tokensOf } from "./source-tokens";

/** A documentation says nothing of a value: `.describe("The order")` is left out. */
function withoutDocs(tokens: readonly string[]) {
  const left: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const documented =
      tokens[index] === "." &&
      tokens[index + 1] === "describe" &&
      tokens[index + 2] === "(" &&
      /^["`]/.test(tokens[index + 3] ?? "") &&
      tokens[index + 4] === ")";
    if (documented) index += 4;
    else left.push(...tokens.slice(index, index + 1));
  }
  return left;
}

/** What `export default <name>("text", content)` says, as far as its text tells: none when it exports none. */
export function exportedCall(text: string, name: string) {
  const { names, rest } = importsOf(tokensOf(text));
  const at = rest.findIndex(
    (token, index) =>
      token === "export" &&
      rest[index + 1] === "default" &&
      rest[index + 2] === name &&
      rest[index + 3] === "(",
  );
  const call = at < 0 ? undefined : partsIn(rest, at + 3);
  const [label, content, ...more] = call?.parts ?? [];
  if (!call || !label || !content) return undefined;
  return {
    label: label.length === 1 ? stringOf(label) : undefined,
    content: withoutDocs(content),
    /** What it is given beside the two. */
    more,
    imports: names,
    /** Everything but its call and its imports. */
    outside: [...rest.slice(0, at), ...rest.slice(call.end + 1)].join(" "),
  };
}

export type ExportedCall = NonNullable<ReturnType<typeof exportedCall>>;

/** What `z.object({ … })` is given, when that is the whole content. */
function shapeOf(content: readonly string[]) {
  if (content.slice(0, 4).join("") !== "z.object(") return undefined;
  const call = partsIn(content, 3);
  return call?.parts.length === 1 && call.end === content.length - 1 ? call.parts[0] : undefined;
}

const LEAVES_OUT = new Set(["optional", "nullish", "default"]);

/** Whether a field may be left out: `.optional()`, `.nullish()` or `.default(…)` ends its schema. */
function mayBeLeftOut(tokens: readonly string[]) {
  const calls: string[] = [];
  let depth = 0;
  for (const [index, token] of tokens.entries()) {
    if (depth === 0 && token === "." && tokens[index + 2] === "(") {
      calls.push(tokens[index + 1] ?? "");
    }
    if (/^[([{]$/.test(token)) depth += 1;
    if (/^[)\]}]$/.test(token)) depth -= 1;
  }
  const last = calls.findLast((call) => call !== "nullable");
  return last !== undefined && LEAVES_OUT.has(last);
}

/** Whether two versions are made with the same: names from the same places, and the same constants. */
export const isMadeAlike = (was: ExportedCall, now: ExportedCall) =>
  was.outside === now.outside &&
  [...now.imports].every(([name, source]) => (was.imports.get(name) ?? source) === source);

/**
 * What a content breaks for the code written for another: a field by its name, or `content` for the
 * whole; nothing when it only gains optional fields. In doubt, it breaks: what this cannot follow is
 * never said to be the same.
 */
export function brokenContent(was: readonly string[], now: readonly string[]): string | undefined {
  // Written as a schema in both, the fields of that schema are compared.
  const shape = shapeOf(was);
  const nextShape = shapeOf(now);
  const whole = shape !== undefined && nextShape !== undefined;
  const fields = fieldsOf(whole ? shape : was);
  const next = fieldsOf(whole ? nextShape : now);
  if (!fields || !next) return was.join(" ") === now.join(" ") ? undefined : "content";
  for (const [name, value] of fields) {
    if (next.get(name)?.join(" ") !== value.join(" ")) return name;
  }
  for (const [name, value] of next) {
    if (!fields.has(name) && !mayBeLeftOut(value)) return name;
  }
  return undefined;
}

/** What a file imports by a path, or by the name of a package of the project: that of the extension is one. */
export const ownImport = (text: string) =>
  [...text.matchAll(/\b(?:from|import)\s*(?:\(\s*)?["']([^"']*)["']/g)]
    .map(([, from = ""]) => from)
    .find((from) => /^(?:[.#]|@repo\/(?!extension-sdk(?:\/|$)))/.test(from));
