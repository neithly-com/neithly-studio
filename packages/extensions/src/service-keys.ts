/**
 * Which services the files of an extension take, those of the tool and those an extension brings
 * (ADR 0110), and the key each carries once installed.
 */

import { broughtName, sharedServiceName } from "./service-files";
import { answeredAs, endOfImports, SDK_NAME, SERVICES } from "./services";
import { PUBLIC_FILE, sharedImports } from "./sharing/imports";
import { importedFile, importsOf, placedTokens, takenOtherwise, tokensOf } from "./source-tokens";

/** The services the extension of a key brings, by their whole name: `acme--payment.payment`. */
export type ServicesFrom = (key: string) => readonly string[];

const OTHER =
  /^"(?:#extensions\/([a-z0-9-]+\/[a-z0-9-]+)|@repo\/([a-z0-9-]+--[a-z0-9-]+)\/public)"$/;

/** The key of the extension a file imports from, by the name the author writes or that of the project. */
const keyIn = (source: string) => {
  const [, id, key] = OTHER.exec(source) ?? [];
  return id?.replace("/", "--") ?? key;
};

/** The own service a file imports by its path: what `./payment.service` exports by default. */
function ownService(path: string, source: string, key: string) {
  const from = /^"(\.{1,2}\/.*\.service)(?:\.[jt]s)?"$/.exec(source)?.[1];
  if (from === undefined) return undefined;
  const file = importedFile(path, from);
  return broughtName(key, file.slice(file.lastIndexOf("/") + 1).replace(/\.service\.ts$/, ""));
}

/** Whether a file of an extension imports from its own `public.ts`. */
const isOwnPublic = (path: string, source: string) =>
  /^"\.{1,2}\//.test(source) &&
  importedFile(path, source.slice(1, -1).replace(/\.js$/, "")) === PUBLIC_FILE;

/** What `source` gives under `name` to the file `path` of the extension `key`, when it is a service. */
type Finder = (source: string, name: string) => string | undefined;

const finder =
  (path: string, key: string, servicesFrom: ServicesFrom): Finder =>
  (source, name) => {
    if (SDK_NAME.test(source)) return SERVICES.find((each) => each === name);
    const own = name === "default" ? ownService(path, source, key) : undefined;
    if (own !== undefined) return servicesFrom(key).includes(own) ? own : undefined;
    const other = isOwnPublic(path, source) ? key : keyIn(source);
    return other === undefined
      ? undefined
      : servicesFrom(other).find(
          (each) => sharedServiceName(each.slice(other.length + 1)) === name,
        );
  };

/** `bankTransfer` is `bank-transfer`: the name of a service from the one it is shared under. */
const dashed = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** Whether the token `at` is the name of `import payment from`, what a file exports by default. */
const isDefaultImport = (tokens: readonly string[], at: number) =>
  tokens[at - 1] === "import" &&
  /^[\w$]+$/.test(tokens[at] ?? "") &&
  /^(?:from|,)$/.test(tokens[at + 1] ?? "");

/** The names a file imports for their types only: nothing is called by them. */
function typesOnly(tokens: readonly string[]) {
  const types = new Set<string>();
  for (const [at, token] of tokens.entries()) {
    if (token !== "import" || /^["'(.]/.test(tokens[at + 1] ?? "")) continue;
    const whole = tokens[at + 1] === "type" && !isDefaultImport(tokens, at + 1);
    const words = tokens.slice(at + (whole ? 2 : 1), tokens.indexOf("from", at));
    const said = words.filter((word) => !/^[{}]$/.test(word)).join(" ");
    for (const each of said.split(",").map((part) => part.trim())) {
      if (whole || /^type (?!as |$)/.test(each)) types.add(each.split(" ").at(-1) ?? "");
    }
  }
  return types;
}

/** The names a file imports, each with where from and what it is there. */
function importedNames(text: string) {
  const tokens = tokensOf(text);
  const defaults = new Set(tokens.filter((_, at) => isDefaultImport(tokens, at)));
  const types = typesOnly(tokens);
  const values = [...importsOf(tokens).names].filter(([local]) => !types.has(local));
  return values.map(([local, from]) => {
    const end = from.lastIndexOf('"#') + 1;
    const name = defaults.has(local) ? "default" : from.slice(end + 1);
    return { local, source: from.slice(0, end), name };
  });
}

/**
 * The service a `*.answer.ts` answers, whoever brings it. Another extension is not there to read as
 * this one is built: what it is asked under says the name.
 */
export function answeredService(path: string, text: string, key: string): string | undefined {
  const local = answeredAs(tokensOf(text));
  const taken = importedNames(text).find((each) => each.local === local);
  if (!taken) return undefined;
  if (SDK_NAME.test(taken.source)) return SERVICES.find((each) => each === taken.name);
  // The default export of its own file: its name is not that of `import payment from`.
  if (taken.source.startsWith('"')) {
    const own = ownService(path, taken.source, key);
    if (own !== undefined) return own;
  }
  const other = isOwnPublic(path, taken.source) ? key : keyIn(taken.source);
  return other === undefined ? undefined : broughtName(other, dashed(taken.name));
}

/** The services an extension brings that a file asks for, but the one it answers. */
export function broughtAsked(
  path: string,
  text: string,
  key: string,
  servicesFrom: ServicesFrom,
): string[] {
  if (!/\.tsx?$/.test(path) || /\.test\.tsx?$/.test(path)) return [];
  const find = finder(path, key, servicesFrom);
  const answered = path.endsWith(".answer.ts") ? answeredAs(tokensOf(text)) : undefined;
  return importedNames(text).flatMap(({ local, source, name }) => {
    if (local === answered || SDK_NAME.test(source)) return [];
    return find(source, name) ?? [];
  });
}

/** The name the service itself has in an installed file, where the extension has its own under its name. */
const ofProject = (name: string) => `project${name.slice(0, 1).toUpperCase()}${name.slice(1)}`;

/**
 * A file of the extension `key` that asks for services, as a project holds it: `email` is made of the
 * service of the project with that key, by which the project agrees to it or not, and by which the
 * files of two extensions never meet. As the start of the name of a table, it is written in the code,
 * where a person reads it.
 */
export function withOwnServices(
  text: string,
  key: string,
  path = "",
  servicesFrom: ServicesFrom = () => [],
) {
  const find = finder(path, key, servicesFrom);
  const tokens = placedTokens(text);
  const words = tokens.map(({ token }) => token);
  const answered = answeredAs(words);
  const edits: { at: number; end: number; written: string; local: string; whole: string }[] = [];
  for (const [index, { token: source }] of tokens.entries()) {
    if (!source.startsWith('"') || tokens[index - 1]?.token !== "from") continue;
    const open = tokens.findLastIndex(
      (each, before) => before < index && /^(?:import|export)$/.test(each.token),
    );
    if (tokens[open]?.token !== "import") continue;
    // `import type { … }`: nothing is called by it.
    if (words[open + 1] === "type" && !isDefaultImport(words, open + 1)) continue;
    for (let at = open + 1; at < index; at += 1) {
      const [before, name, as, alias] = tokens.slice(at - 1, at + 3);
      if (!before || !name || before.token === "as" || before.token === "type") continue;
      // `import payment from`: what the file exports by default, under the name it has here.
      const isDefault = isDefaultImport(words, at);
      const service = find(source, isDefault ? "default" : name.token);
      const last = as?.token === "as" && alias ? alias : name;
      const local = last.token;
      // An answer is given for everybody: it is the service itself that it needs.
      if (service === undefined || local === answered) continue;
      // Two extensions may each share a `payment`: the names of a file tell them apart.
      const whole = ofProject(SDK_NAME.test(source) ? name.token : local);
      const written = isDefault ? whole : `${name.token} as ${whole}`;
      edits.push({ at: name.from, end: last.to, written, local, whole });
    }
  }
  if (edits.length === 0) return text;
  let imported = text;
  for (const { at, end, written } of edits.toReversed()) {
    imported = `${imported.slice(0, at)}${written}${imported.slice(end)}`;
  }
  const end = endOfImports(imported);
  const own = [
    "\n\n// What this extension asks of the project, which agrees to it in Project settings, Services.",
    ...edits.map(({ local, whole }) => `const ${local} = ${whole}.of(${JSON.stringify(key)});`),
  ].join("\n");
  return `${imported.slice(0, end)}${own}\n${imported.slice(end).replace(/^\n/, "")}`;
}

/**
 * The services a file of an extension takes where its key cannot be: whole (`import * as`), handed on
 * to another file, with `optional`, or in a file installed before what it imports was a service.
 */
export function unkeyedServices(
  path: string,
  text: string,
  key: string,
  servicesFrom: ServicesFrom,
): string[] {
  if (!/\.tsx?$/.test(path)) return [];
  const find = finder(path, key, servicesFrom);
  const tokens = tokensOf(text);
  const answered = answeredAs(tokens);
  const isKeyed = (local: string) =>
    tokens.some(
      (token, at) => token === local && tokens[at + 1] === "." && tokens[at + 2] === "of",
    );
  const found = importedNames(text).flatMap(({ local, source, name }) =>
    local === answered || SDK_NAME.test(source) || isKeyed(local) ? [] : (find(source, name) ?? []),
  );
  for (const { id, optional, names } of sharedImports(text)) {
    const other = id.replace("/", "--");
    const services = servicesFrom(other);
    if (services.length === 0) continue;
    const shared = services.map((each) => sharedServiceName(each.slice(other.length + 1)));
    const source = new RegExp(`^"(?:#extensions/${id}|@repo/${other}/public)"$`);
    if (takenOtherwise(tokens, source, shared)) found.push(...services);
    if (optional) found.push(...services.filter((_, at) => names.includes(shared[at] ?? "")));
  }
  return [...new Set(found)];
}

/** Whether a file hands a service of its extension on to another file: only `public.ts` shares one. */
export const handsServiceOn = (path: string, text: string, key: string, brought: ServicesFrom) =>
  path !== PUBLIC_FILE &&
  tokensOf(text).some(
    (token, at, tokens) =>
      brought(key).includes(ownService(path, token, key) ?? "") &&
      takenOtherwise(tokens.slice(0, at + 1), /^"\.{1,2}\//, ["default"]),
  );
