/**
 * The services an extension brings (`*.service.ts`, ADR 0110), read from their text without running
 * it: the text shown, their functions, and whether a release changes what those take and give. Others
 * ask and answer them, so a service only ever gains optional fields.
 */

import { brokenContent, exportedCall, isMadeAlike, ownImport } from "./exported-call";
import { camel } from "./node-names";
import { fieldsOf, importsOf, placedTokens, sizeProblem, tokensOf } from "./source-tokens";

/** The first version of the tool that installs a service an extension brings. */
export const BROUGHT_SERVICES_SINCE = "2026.12.28";

const SDK_SERVICE = /^"(?:@neithly-com\/sdk|@repo\/extension-sdk)"#service$/;

/** The name of a service, that of its file: `payment`. */
export const serviceName = (file: string) =>
  file.slice(file.lastIndexOf("/") + 1).replace(/\.service\.ts$/, "");

/** What `public.ts` shares it under, and what the code that asks for it imports: `bankTransfer`. */
export const sharedServiceName = (name: string) => camel(name);

/** What a project calls it, whoever brings it: two extensions may each have a `payment`. */
export const broughtName = (key: string, name: string) => `${key}.${name}`;

/** The name of a service an extension brings, as a plan and the lock say it: `acme--shop.payment`. */
export const BROUGHT_NAME =
  /^[a-z0-9][a-z0-9-]*--[a-z0-9][a-z0-9-]*\.[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*$/;

/** A service says a few functions: past this, its file is refused rather than read. */
const MAX_SERVICE_KB = 50;

/** The name a file imports the `service(…)` of the SDK under, if it does. */
const importedAs = (text: string) =>
  text.includes("service")
    ? [...importsOf(tokensOf(text)).names].find(([, from]) => SDK_SERVICE.test(from))?.[0]
    : undefined;

/** Whether a file brings a service: a NestJS one of the same ending is free code. */
export const bringsService = (file: string, text: string) =>
  file.endsWith(".service.ts") && importedAs(text) !== undefined;

const readService = (text: string) => exportedCall(text, importedAs(text) ?? "service");

/**
 * What a function or a field may be called: the file to fill in is made of these names. A service
 * keeps three of them for itself.
 */
const isField = (name: string) => /^[A-Za-z_$][\w$]*$/.test(name);
const isName = (name: string) => isField(name) && !/^(?:answer|available|of)$/.test(name);

/** The functions of a service, each with what it takes and gives; none when its text says otherwise. */
function functionsOf(content: readonly string[]) {
  const functions = fieldsOf(content);
  if (!functions || functions.size === 0) return undefined;
  const read = new Map<string, { input: readonly string[]; output: readonly string[] }>();
  for (const [name, described] of functions) {
    const said = fieldsOf(described);
    const input = said?.get("input");
    const output = said?.get("output");
    if (!input || !output || said?.size !== 2 || !isName(name)) return undefined;
    if (![...(fieldsOf(input)?.keys() ?? [])].every(isField)) return undefined;
    read.set(name, { input, output });
  }
  return read;
}

/** The functions of a service, each with the names of what it takes: what whoever answers it writes. */
export const serviceFunctions = (text: string): Record<string, string> =>
  Object.fromEntries(
    [...(functionsOf(readService(text)?.content ?? []) ?? [])].map(([name, { input }]) => [
      name,
      [...(fieldsOf(input)?.keys() ?? [])].join(", "),
    ]),
  );

/** The text a service is shown by; none when it is not written there as a string. */
export const serviceLabel = (text: string) => readService(text)?.label;

/** What is wrong with how a file uses `service(…)`, if anything. */
export function serviceFileProblems(file: string, text: string, publicText = ""): string[] {
  if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file) || importedAs(text) === undefined) {
    return [];
  }
  if (!file.endsWith(".service.ts")) {
    return [`${file}: service(…) is written in a file of its own, as payment.service.ts`];
  }
  const size = sizeProblem(file, text, MAX_SERVICE_KB, "a service");
  if (size !== undefined) return [size];
  const said = readService(text);
  // Its name in a project is the third thing it is given, which the tool writes.
  if (!said?.label || said.more.length > 0 || !functionsOf(said.content)) {
    return [
      `${file}: no export default service("…", { charge: { input: { … }, output: { … } } }), its text and its functions written there, each name a plain word`,
    ];
  }
  const own = ownImport(text);
  const name = serviceName(file);
  return [
    ...(own === undefined
      ? []
      : [`${file}: it imports ${own}, and a service says all it takes and gives in its own file`]),
    ...(BROUGHT_NAME.test(broughtName("a--b", name))
      ? []
      : [
          `${file}: its name is that of the service, in lowercase words joined by dashes: payment.service.ts`,
        ]),
    ...(isShared(file, publicText)
      ? []
      : [
          `public.ts: it does not share ${file}: write export { default as ${sharedServiceName(name)} } from "./${file.replace(/\.ts$/, "")}"`,
        ]),
  ];
}

/** Whether `public.ts` shares a service under its name, straight from its file. */
function isShared(file: string, publicText: string) {
  const tokens = tokensOf(publicText);
  const wanted = sharedServiceName(serviceName(file));
  return tokens.some((token, index) => {
    if (token !== "export" || tokens[index + 1] !== "{") return false;
    const end = tokens.indexOf("}", index);
    const from = tokens[end + 2]?.replace(/^"\.\/(.*?)(?:\.[jt]s)?"$/, "$1.ts");
    return (
      tokens[end + 1] === "from" &&
      from === file &&
      ` ${tokens.slice(index + 2, end).join(" ")} `.includes(` default as ${wanted} `)
    );
  });
}

/**
 * What a new text of a service breaks for whoever asks or answers it: a function or one of its fields
 * by its name (`charge.amount`), or `content` for the whole; nothing when it only gains optional
 * fields. A function more is one nobody answers yet: it is another service.
 */
export function brokenService(before: string, after: string): string | undefined {
  const was = readService(before);
  const now = readService(after);
  const functions = functionsOf(was?.content ?? []);
  const next = functionsOf(now?.content ?? []);
  if (!was || !now || !functions || !next) {
    return tokensOf(before).join(" ") === tokensOf(after).join(" ") ? undefined : "content";
  }
  if (!isMadeAlike(was, now)) return "content";
  for (const name of new Set([...functions.keys(), ...next.keys()])) {
    const one = functions.get(name);
    const other = next.get(name);
    if (!one || !other) return name;
    const broken = brokenContent(one.input, other.input) ?? brokenContent(one.output, other.output);
    if (broken !== undefined) return broken === "content" ? name : `${name}.${broken}`;
  }
  return undefined;
}

/**
 * A service with the name the project agrees to it by, as a project holds it. Written in the code by
 * the tool, as the key of an extension is where it asks (ADR 0104).
 */
export function withServiceName(file: string, text: string, key: string) {
  if (!bringsService(file, text)) return text;
  const placed = placedTokens(text);
  const local = importedAs(text);
  const at = placed.findIndex(
    ({ token }, index) =>
      token === "export" &&
      placed[index + 1]?.token === "default" &&
      placed[index + 2]?.token === local &&
      placed[index + 3]?.token === "(",
  );
  if (at < 0) return text;
  let depth = 0;
  for (let index = at + 3; index < placed.length; index += 1) {
    const { token = "", from = 0 } = placed[index] ?? {};
    if (/^[([{]$/.test(token)) depth += 1;
    if (/^[)\]}]$/.test(token)) depth -= 1;
    if (depth > 0) continue;
    const last = placed[index - 1]?.to ?? from;
    const name = JSON.stringify(broughtName(key, serviceName(file)));
    return `${text.slice(0, last)}, { name: ${name} }${text.slice(from)}`;
  }
  return text;
}
