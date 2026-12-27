import { type PlanElement, planElements } from "./elements";
import type { Plan, PlanOperation } from "./plan";
import { PUBLIC_FILE } from "./sharing/imports";

/**
 * What an element turned off takes with it (ADR 0097, "Turning off an element"): the files and the
 * variables that only it served. The tool reads the links from the code of the extension and does
 * not ask its author for them: the static imports between its files, and the names of its
 * variables found in their text.
 *
 * Only a free file and a variable follow. A table, a workflow, a route or an event is never turned
 * off for the developer: a table holds rows, and the others are a choice they make.
 *
 * What it misses, a dynamic import or a name built in code, leaves the element on: a file or a
 * variable is never turned off wrongly, it can only be kept.
 */
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'](\.[^"']*)["']/g;

/** The files of the package a file imports by a relative path, among those the plan copies. */
function importsOf(file: string, text: string, copied: ReadonlySet<string>) {
  const found: string[] = [];
  for (const [, specifier] of text.matchAll(IMPORT)) {
    const parts = file.split("/").slice(0, -1);
    for (const part of specifier!.split("/")) {
      if (part === "..") parts.pop();
      else if (part !== "." && part !== "") parts.push(part);
    }
    // `./x.js` names `x.ts` in code written for Node's resolution: both are tried.
    const base = parts.join("/");
    const bare = base.replace(/\.(?:m?js|jsx)$/, "");
    const target = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}/index.ts`,
      `${bare}.ts`,
      `${bare}.tsx`,
    ].find((path) => copied.has(path));
    if (target !== undefined) found.push(target);
  }
  return found;
}

/** The files a set of files reaches, themselves included, through the imports. */
function reach(from: Iterable<string>, imports: ReadonlyMap<string, readonly string[]>) {
  const seen = new Set<string>();
  const todo = [...from];
  for (let file = todo.pop(); file !== undefined; file = todo.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    todo.push(...(imports.get(file) ?? []));
  }
  return seen;
}

/** The operations that are an element of their own: the others are code the extension keeps. */
const ELEMENT_OPERATIONS: ReadonlySet<string> = new Set([
  "table",
  "route",
  "workflow",
  "event",
  "env",
]);

const rootOf = (element: PlanElement) => (element.file === undefined ? [] : [element.file]);

/**
 * The elements that follow the ones turned off, each with the elements it served and that are off:
 * a free file no file that stays reaches any more, and a variable only files that go name.
 */
export function followLinks(
  plan: Plan,
  read: (path: string) => string | undefined,
  off: ReadonlySet<string>,
): Map<string, string[]> {
  const elements = planElements(plan);
  const copied = new Set(
    plan.operations.flatMap((operation) => (operation.op === "files" ? operation.paths : [])),
  );
  const imports = new Map(
    [...copied].map((file) => [file, importsOf(file, read(file) ?? "", copied)] as const),
  );
  // What always stays: the files of an element that is on, and those an operation that is not an
  // element names (a hook, a node, a provider, a check). `public.ts` too: other extensions import it,
  // which nothing here shows.
  // By the kind of the operation, not by its file: a hook may name the file of a route, and that
  // file stays when the route goes.
  const alone = (operation: PlanOperation) =>
    operation.op !== "files" && !ELEMENT_OPERATIONS.has(operation.op) && "file" in operation;
  const stays = reach(
    [
      ...elements.filter((e) => e.kind !== "file" && !off.has(e.id)).flatMap(rootOf),
      ...plan.operations.flatMap((operation) =>
        alone(operation) && "file" in operation ? [operation.file] : [],
      ),
      ...(copied.has(PUBLIC_FILE) && !off.has(`file:${PUBLIC_FILE}`) ? [PUBLIC_FILE] : []),
    ],
    imports,
  );
  const goes = elements.filter((element) => element.kind !== "file" && off.has(element.id));
  const servedBy = new Map<string, string[]>();
  const dead = new Set<string>();
  for (const element of goes) {
    for (const file of reach(rootOf(element), imports)) {
      if (stays.has(file)) continue;
      dead.add(file);
      servedBy.set(file, [...(servedBy.get(file) ?? []), element.id]);
    }
  }
  const linked = new Map<string, string[]>();
  const freeFiles = new Set<string>();
  for (const element of elements) {
    if (element.kind !== "file" || element.file === undefined) continue;
    if (!off.has(element.id)) freeFiles.add(element.file);
    if (dead.has(element.file) && !stays.has(element.file) && !off.has(element.id)) {
      linked.set(element.id, servedBy.get(element.file) ?? []);
    }
  }
  // A free file that is on and no file reaches stays a file of the extension: it keeps its variables.
  const live = new Set([...stays, ...[...freeFiles].filter((file) => !dead.has(file))]);
  for (const element of elements) {
    if (element.kind !== "env" || off.has(element.id)) continue;
    const name = new RegExp(`\\b${element.id.slice("env:".length)}\\b`);
    const users = [...copied].filter((file) => name.test(read(file) ?? ""));
    if (users.length === 0 || users.some((file) => live.has(file))) continue;
    const by = new Set(users.flatMap((file) => servedBy.get(file) ?? []));
    if (by.size > 0) linked.set(element.id, [...by]);
  }
  return linked;
}
