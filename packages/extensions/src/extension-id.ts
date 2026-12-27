/**
 * How an extension is named (ADR 0101): the owner of its GitHub repository, then its name. One rule
 * for the manifest that gives the name, for the code that imports it and for the commands that take it.
 */

/** Lowercase words joined by dashes, as regular expression text. */
const NAME = String.raw`[a-z][a-z0-9]*(?:-[a-z0-9]+)*`;
const OWNER = "[A-Za-z0-9-]{1,39}";

/** `neithly-com/mail`, as regular expression text, for a pattern that reads it in a code. */
export const EXTENSION_ID = String.raw`${OWNER}\/${NAME}`;
/** `neithly-com--mail`, the key of an extension in a project, as regular expression text. */
export const EXTENSION_KEY = `[a-z0-9-]{1,39}--${NAME}`;

const WHOLE_ID = new RegExp(`^${EXTENSION_ID}$`);
export const isExtensionId = (id: string) => WHOLE_ID.test(id);

/** The key of an extension from its id: GitHub reads an owner in any case, a folder does not. */
export function keyOfId(id: string) {
  const slash = id.indexOf("/");
  return `${id.slice(0, slash).toLowerCase()}--${id.slice(slash + 1)}`;
}

/** The id a key stands for: a name has no two dashes in a row. */
export function idOfKey(key: string) {
  const dashes = key.lastIndexOf("--");
  return `${key.slice(0, dashes)}/${key.slice(dashes + 2)}`;
}
