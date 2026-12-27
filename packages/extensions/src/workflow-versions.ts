import { posix } from "node:path";

import { eventName } from "./event-files";
import { bringsService } from "./service-files";
import { LINKS_FILE } from "./sharing/links";
import { importsOf, partsIn, stringOf, tokensOf } from "./source-tokens";
import { readWorkflow, stepCalls } from "./workflow-files";

/**
 * Whether the runs under way of a workflow of an extension can go on with another code of it, and
 * the old code to keep for them when they cannot (ADR 0097). A run does again, from the top, all that
 * is around its steps: this compares that, and in doubt says it changed. A run kept on its old
 * code for nothing costs a few files; one put on another code may send a mail or a payment twice.
 */

/** A file of the package, by its path there. */
export type ReadFile = (path: string) => string | undefined;

/**
 * Never kept twice: the runs read the tables of today, an event only gains optional fields, and the
 * links to the other extensions (ADR 0109) say which are there today: a copy would need them for ever.
 */
const SHARED = new RegExp(`\\.(?:table|event)\\.ts$|^${LINKS_FILE.replace(".", "\\.")}$`);

/** So is a service the extension brings (ADR 0110): a copy would be another one, that nobody answers. */
const isShared = (path: string, read: ReadFile) =>
  SHARED.test(path) || (path.endsWith(".service.ts") && bringsService(path, read(path) ?? ""));

const IMPORTED = /(\b(?:from|import)\s*(?:\(\s*)?)(["'])(\.{1,2}(?:\/[^"']*)?)\2/g;

/** The files of its package a code imports, as it says them. */
const importedBy = (text: string) => [...text.matchAll(IMPORTED)].map(([, , , from = ""]) => from);

/** What one file says, read once however many workflows and names lead to it. */
type Said = { text: string; imports: string[]; code?: string };
const SAID = new WeakMap<ReadFile, Map<string, Said>>();

function saidBy(path: string, read: ReadFile) {
  const files = SAID.get(read) ?? new Map<string, Said>();
  SAID.set(read, files);
  const text = read(path) ?? "";
  let said = files.get(path);
  if (said?.text !== text) {
    said = { text, imports: importedBy(text) };
    files.set(path, said);
  }
  return said;
}

/** The code of a file, the same whatever its formatter. */
function codeOf(path: string, read: ReadFile) {
  const said = saidBy(path, read);
  said.code ??= tokensOf(said.text).join(" ");
  return said.code;
}

/** The file that `from` names in `file`, among those `read` knows. */
function resolved(file: string, from: string, read: ReadFile) {
  const path = posix.join(posix.dirname(file), from).replace(/\/$/, "");
  if (path.startsWith("..")) return undefined;
  // The tool writes it last, once all that comes with an install is known: it is there, read or not.
  if (`${path}.ts` === LINKS_FILE) return LINKS_FILE;
  // Without its ending it may be a folder, `./wait` for `wait/index.ts`, which is not to be read.
  const written = /\.(?:ts|js|json)$/.test(path) ? [path, path.replace(/\.js$/, ".ts")] : [];
  return [...written, `${path}.ts`, posix.join(path, "index.ts")].find(
    (each) => read(each) !== undefined,
  );
}

/** The files of the package that `file` runs with, itself included, but those never kept twice. */
export function filesOfWorkflow(file: string, read: ReadFile): string[] {
  const seen = new Set<string>();
  const left = [file];
  for (let path = left.pop(); path !== undefined; path = left.pop()) {
    if (seen.has(path) || isShared(path, read)) continue;
    seen.add(path);
    for (const from of saidBy(path, read).imports) {
      const next = resolved(path, from, read);
      if (next !== undefined) left.push(next);
    }
  }
  return [...seen].sort();
}

/** The words of the language, which name nothing, and `async`, which no one takes as a name. */
const WORDS = new Set(
  "async await break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof let new null return static super switch this throw true try typeof var void while with yield".split(
    " ",
  ),
);

/**
 * The names a code uses, not those of the fields it reads: `a.b` uses `a`, and `...a` too. A template
 * is one token: each of its words counts, those of its text included, for want of telling them apart.
 */
function namesIn(tokens: readonly string[]) {
  const names = new Set<string>();
  for (const [index, token] of tokens.entries()) {
    const field = tokens[index - 1] === "." && tokens[index - 2] !== ".";
    const words = token.includes("`")
      ? (token.match(/[\p{ID_Continue}$]+/gu) ?? [])
      : field
        ? []
        : [token];
    for (const word of words)
      if (/^[\p{ID_Start}_$]/u.test(word) && !WORDS.has(word)) names.add(word);
  }
  return names;
}

/** The code of a handler with each of its steps reduced to its key, whatever it does and is called. */
function aroundSteps(handler: readonly string[]) {
  const out: string[] = [];
  let done = 0;
  for (const { at, end, key } of stepCalls(handler)) {
    // A step in the work of another is part of that work.
    if (at < done || key === undefined) continue;
    out.push(...handler.slice(done, at), `step ${key}`);
    done = end + 1;
  }
  out.push(...handler.slice(done));
  // What it is given, `({ input, step })`: asking for one more thing changes nothing by itself.
  const open = out.indexOf("(");
  const given = open < 0 || open > 1 ? undefined : partsIn(out, open);
  const [first, ...more] = given?.parts ?? [];
  const plain = more.length === 0 && first?.every((token) => /^[\w${},]+$/.test(token));
  return given && plain ? [...out.slice(0, open), ...out.slice(given.end + 1)] : out;
}

/** What a run does again of the workflow in `file`: none when it cannot be told. */
function replayed(file: string, read: ReadFile): string | undefined {
  const text = read(file);
  const said = text === undefined ? undefined : readWorkflow(file, text);
  if (text === undefined || !said?.start || said.problems.length > 0) return undefined;
  const { names, rest } = importsOf(tokensOf(text));
  // `import "./file"` and `import(…)` name nothing: what uses them is not followed.
  if (rest.includes("import")) return undefined;
  const at = rest.findIndex((token, index) => token === "workflow" && rest[index + 1] === "(");
  const call = partsIn(rest, at + 1);
  const handler = call?.parts[2];
  if (!call || !handler) return undefined;
  const code = aroundSteps(handler);
  const used = namesIn(code);

  // The rest of its file, when it holds a name the code around the steps uses: how it is declared, by a
  // pattern or after another, is not looked at.
  const outside = [...rest.slice(0, at), ...rest.slice(call.end + 1)];
  const there = namesIn(outside);
  const kept = [...used].some((name) => there.has(name)) ? outside : [];
  for (const name of namesIn(kept)) used.add(name);

  const from: string[] = [];
  // Each file is said once, in the order it is met, then by its number: many names may come from it.
  const met = new Map<string, number>();
  const say = (target: string) => {
    const left = [target];
    for (let path = left.pop(); path !== undefined; path = left.pop()) {
      const known = met.get(path);
      from.push(known === undefined ? codeOf(path, read) : `${known}`);
      if (known !== undefined) continue;
      met.set(path, met.size);
      for (const each of saidBy(path, read).imports) {
        const next = resolved(path, each, read);
        if (next !== undefined && !isShared(next, read)) left.push(next);
      }
    }
  };
  for (const [name, source] of [...names].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!used.has(name)) continue;
    const [quoted = "", what = ""] = source.split("#");
    const path = stringOf([quoted]);
    const target = path?.startsWith(".") ? resolved(file, path, read) : undefined;
    // A file of the package that is not found: what it says is not known.
    if (target === undefined && path?.startsWith(".")) return undefined;
    if (target === undefined) from.push(`${name} ${source}`);
    else if (isShared(target, read)) from.push(`${name} ${what} ${target.split("/").at(-1)}`);
    else {
      from.push(`${name} ${what}`);
      say(target);
    }
  }
  const { start } = said;
  // The time of a schedule starts new runs: those under way do not know it.
  const on = "on" in start ? eventName(start.on) : "a time";
  return JSON.stringify([on, code, kept, from]);
}

/** Whether the runs under way of a workflow go on with its new code. */
export function sameRun(file: string, before: ReadFile, after: ReadFile, now = file): boolean {
  const was = replayed(file, before);
  const is = replayed(now, after);
  if (was !== undefined && is !== undefined) return was === is;
  // What cannot be read is the same when nothing of it changed.
  const files = filesOfWorkflow(file, before);
  return (
    file === now &&
    files.join() === filesOfWorkflow(now, after).join() &&
    files.every((path) => codeOf(path, before) === codeOf(path, after))
  );
}

/** Where the code of a version of a workflow is kept in the package: `kept/thank-customer.v1`. */
export const keptFolder = (name: string, version: number) => `kept/${name}.v${version}`;

/** The tables and the events of the package that `text`, at `path`, imports. */
export const sharedBy = (path: string, text: string, read: ReadFile) =>
  importedBy(text).flatMap((from) => {
    const target = resolved(path, from, read);
    return target !== undefined && isShared(target, read) ? [target] : [];
  });

/**
 * `text`, the code of `path` written at `place`: the tables and the events it imports are found
 * where `placeOf` says each is now.
 */
export function withShared(
  text: string,
  path: string,
  place: string,
  read: ReadFile,
  placeOf: (path: string) => string,
) {
  return text.replace(IMPORTED, (whole, before: string, quote: string, from: string) => {
    const target = resolved(path, from, read);
    if (target === undefined || !isShared(target, read)) return whole;
    const to = posix.relative(posix.dirname(place), placeOf(target));
    const written = from.endsWith(".ts") ? to : to.replace(/\.ts$/, "");
    return `${before}${quote}${written.startsWith(".") ? written : `./${written}`}${quote}`;
  });
}

/**
 * The files to write to keep the code `file` runs with in `folder`, by their path in the package: at
 * the same places under it, so that they find each other. Their tables and their events stay
 * those of the package, at `placeOf`, which says where an event the release dropped went.
 */
export function keptCode(
  file: string,
  folder: string,
  read: ReadFile,
  placeOf: (path: string) => string = (path) => path,
): Record<string, string> {
  return Object.fromEntries(
    filesOfWorkflow(file, read).map((path) => {
      const place = `${folder}/${path}`;
      return [place, withShared(read(path) ?? "", path, place, read, placeOf)];
    }),
  );
}
