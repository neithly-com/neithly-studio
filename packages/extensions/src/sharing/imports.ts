import { posix } from "node:path";

import { withoutComments, withoutTexts } from "../code-text";

/**
 * What the extensions share with each other (ADR 0107), read from their text: an author shares what
 * `public.ts` exports, and another writes `import { sendMail } from "#extensions/neithly-com/mail"`,
 * or `optional("#extensions/neithly-com/mail")` when it does without it.
 */

/** The one file others may import, at the root of an extension. */
export const PUBLIC_FILE = "public.ts";

export const ID = String.raw`[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*`;
const KEY = String.raw`[a-z0-9][a-z0-9-]*--[a-z0-9][a-z0-9-]*`;
/** The name the author writes, or the one an install gives it in the project. */
const FROM = String.raw`(["'])(?:#extensions\/(${ID})|@repo\/(${KEY})\/public)`;

export type SharedImport = {
  /** `neithly-com/mail`. */
  id: string;
  /** Whether the code does without it: `optional(…)`. */
  optional: boolean;
  /** What the code takes from it, as far as its text says. */
  names: string[];
};

const idOf = (id: string | undefined, key = "") => id ?? key.replace("--", "/");

/** What a clause takes: `{ a, type B as C }` is `a` and `B`, `* as mail` what follows `mail.`. */
function namesIn(clause: string, code: string): string[] {
  const names: string[] = [];
  const braces = /\{([^}]*)\}/.exec(clause)?.[1];
  for (const each of braces?.split(",") ?? []) {
    const name = /^\s*(?:type\s+)?([\w$]+)/.exec(each)?.[1];
    if (name) names.push(name);
  }
  const all = /\*\s*as\s+([\w$]+)/.exec(clause)?.[1];
  if (all) names.push(...readOf(all, code));
  const first = /^\s*([\w$]+)\s*(?:,|$)/.exec(clause)?.[1];
  if (first) names.push("default");
  return names;
}

/** A name of the code in a pattern. Not `RegExp.escape`, which the oldest Node of the command lacks. */
const escaped = (name: string) => name.replaceAll("$", String.raw`\$`);

/** What the code reads of a name: `mail.sendMail`, `mail?.sendMail`, and not `"./mail.js"`. */
const readOf = (name: string, code: string) =>
  [
    ...code
      .replaceAll(/(["'])[^"'\n]*\1/g, '""')
      .matchAll(new RegExp(String.raw`(?<![.\w$])${escaped(name)}\s*!?\s*\??\.\s*([\w$]+)`, "g")),
  ].map((found) => found[1] ?? "");

/** The extensions a file imports. */
export function sharedImports(text: string): SharedImport[] {
  if (!text.includes("#extensions/") && !text.includes("/public")) return [];
  const code = withoutTexts(text);
  const found: SharedImport[] = [];
  const add = (id: string, optional: boolean, names: string[]) => {
    const same = found.find((each) => each.id === id && each.optional === optional);
    if (same) same.names = [...new Set([...same.names, ...names])];
    else found.push({ id, optional, names: [...new Set(names)] });
  };
  const statements = new RegExp(
    String.raw`(?<![.\w$])(?:import|export)\s+(?:type\s+(?=[{*\w]))?([\w$*\s{},]*?)\s*from\s*${FROM}\2`,
    "g",
  );
  for (const [, clause = "", , id, key] of code.matchAll(statements)) {
    add(idOf(id, key), false, namesIn(clause, code));
  }
  // `import("…")`, for its value or in a type, and `import "…"`.
  for (const [, , id, key] of code.matchAll(
    new RegExp(String.raw`(?<![.\w$])import\s*\(?\s*${FROM}\1`, "g"),
  )) {
    add(idOf(id, key), false, []);
  }
  const calls = new RegExp(
    String.raw`(?:(?:const|let)\s+([\w$]+|\{[^}]*\})\s*=\s*)?(?<![.\w$])optional\s*\(\s*${FROM}\2`,
    "g",
  );
  for (const [, binding, , id, key] of code.matchAll(calls)) {
    const names =
      binding === undefined
        ? []
        : binding.startsWith("{")
          ? namesIn(binding, code)
          : readOf(binding, code);
    add(idOf(id, key), true, names);
  }
  return found;
}

/**
 * The names of an extension written where no import reads them: `optional(name)`, `"#extensions/mail"`,
 * a file inside another extension. Installed, they would lead nowhere.
 */
export function misplacedNames(text: string): string[] {
  if (!text.includes("#extensions/")) return [];
  const code = withoutComments(text);
  const right = new RegExp(String.raw`(?:\bfrom|\bimport|\boptional)\s*\(?\s*${FROM}\1`, "g");
  return [...code.replace(right, "").matchAll(/(["'`])(#extensions\/[^"'`\n]*)\1/g)].map(
    (each) => each[2] ?? "",
  );
}

/** The packages a file imports whose name could be that of an extension: `@neithly-com/mail`. */
export const scopedImports = (text: string): string[] => [
  ...new Set(
    [
      ...withoutTexts(text).matchAll(
        /(?:\bfrom|\bimport)\s*\(?\s*["']@([a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*)["'/]/g,
      ),
    ].map((each) => each[1] ?? ""),
  ),
];

/** Whether a code calls `name`, that of an extension or of what it was taken apart into. */
export const isCalled = (name: string, text: string) =>
  new RegExp(String.raw`(?<![\w$])${escaped(name)}\s*(?:\?\.\s*)?\(`).test(withoutTexts(text));

/** The files the relative import `specifier` of `path` may name, in the order they are tried. */
export function filesOf(path: string, specifier: string) {
  const target = posix.join(posix.dirname(path), specifier);
  return /\.[jt]s$/.test(target)
    ? [target.replace(/\.js$/, ".ts")]
    : [`${target}.ts`, `${target}/index.ts`];
}

/** The relative imports of a file: `./send`. */
export const relativeImports = (text: string) => [
  ...new Set(
    [...withoutTexts(text).matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)].map(
      (each) => each[1] ?? "",
    ),
  ),
];

/** What a file shares again whole, `export * from "…"`: no name of it can be read there. */
export const sharedWhole = (text: string) =>
  [
    ...withoutTexts(text).matchAll(
      /(?<![.\w$])export\s*(?:type\s*)?\*\s*from\s*["']([^."'][^"']*)["']/g,
    ),
  ].map((each) => each[1] ?? "");
