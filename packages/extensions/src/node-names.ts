/**
 * The names a workflow calls the nodes of an extension by (ADR 0068): `hash-password.node.ts` of
 * `neithly-com--basic-auth` is `BasicAuth.hashPassword`. The only place that makes them: the
 * readers take them from the `src/extensions.ts` the tool writes.
 */

const camel = (text: string) =>
  text.replace(/[^A-Za-z0-9]+(.)?/g, (_, next: string | undefined) => (next ?? "").toUpperCase());

/** A name code can hold: none starts with a digit. */
const safe = (name: string) => (/^\d/.test(name) ? `_${name}` : name);

/** The name of a node in the lists of the tool: its file without its folder and suffix. */
export const nodeName = (file: string) =>
  file.slice(file.lastIndexOf("/") + 1).replace(/\.node\.ts$/, "");

/** The function of a node: `hashPassword`. */
export const nodeFunction = (file: string) => safe(camel(nodeName(file)));

/**
 * The names of JavaScript and of Node an extension could take. Written here rather than asked of
 * `globalThis`: a name a later version adds would rename the object, and break the code that has it.
 */
const TAKEN = new Set(
  (
    "Array ArrayBuffer Atomics Blob Boolean Buffer DataView Date Error Event EventTarget File " +
    "FormData Function Headers Infinity Intl Iterator JSON Map Math NaN Navigator Number Object " +
    "Performance Promise Proxy Reflect RegExp Request Response Set Storage String Symbol Temporal " +
    "WeakMap WeakRef WeakSet WebSocket Worker"
  ).split(" "),
);

/**
 * The object of an extension, from its key: `BasicAuth`. A name JavaScript has already (`Date`)
 * takes a suffix: importing it would hide the other from the whole file.
 */
export function nodesObject(key: string) {
  const id = key.split("--").at(-1)!;
  const name = camel(id);
  const object = safe(name.charAt(0).toUpperCase() + name.slice(1));
  return TAKEN.has(object) ? `${object}Extension` : object;
}
