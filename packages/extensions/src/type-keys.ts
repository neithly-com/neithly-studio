import { bracketsOf, importsOf, placedTokensOf } from "./source-tokens";
import {
  callsOf,
  filesRead,
  sdkNames,
  targetOf,
  targetsIn,
  typeKey,
  typeName,
  USERS,
} from "./table-needs";

// The types of an extension under the names the project gives them, with its key (ADR 0100).

/**
 * The names a file of the extension `key` can point at a row by (`people.link()`), each with its
 * type as the project names it.
 */
export function linkedNames(
  files: Readonly<Record<string, string>>,
  file: string,
  key: string,
): Record<string, string> {
  const read = filesRead(files);
  const targets = targetsIn(read);
  const own = read.find((each) => each.file === file);
  const local = [...targets].flatMap(([target, type]) =>
    target.startsWith(`${file}#`) ? [[target.slice(file.length + 1), type] as const] : [],
  );
  const imported = [...(own?.names ?? [])].flatMap(([name, source]) => {
    const type = targets.get(targetOf(file, name, source));
    return type === undefined ? [] : [[name, type] as const];
  });
  return Object.fromEntries(
    [...local, ...imported].map(([name, type]) => [
      name,
      type === USERS ? USERS : typeKey(key, type),
    ]),
  );
}

/**
 * A file with the key of its extension in what it asks for (`users.with({ … }, "acme--login")`), as a
 * project holds it: the columns matched are written under that key. One an author wrote is replaced:
 * an extension reads its own columns.
 */
export function withTypeKeys(path: string, text: string, key: string) {
  if (!/\bfrom\s*["'](?:@neithly-com\/sdk|@repo\/extension-sdk)\/table["']/.test(text)) return text;
  const placed = placedTokensOf(text);
  const tokens = placed.map(({ token }) => token);
  const { users, tableType } = sdkNames(importsOf(tokens).names);
  const brackets = bracketsOf(tokens);
  const written = [
    ...callsOf(tokens, users, "with").map(({ open }) => ({ open, given: 1, key })),
    ...callsOf(tokens, tableType).map(({ open }) => ({
      open,
      given: 2,
      key: typeKey(key, typeName(path)),
    })),
  ].toSorted((a, b) => b.open - a.open);
  let next = text;
  for (const call of written) {
    const bracket = brackets.get(call.open);
    if (!bracket || bracket.end === call.open + 1) continue;
    const last = bracket.commas[call.given - 1] ?? bracket.end;
    const from = placed[last - 1]?.to ?? 0;
    const to = placed[bracket.end - 1]?.to ?? from;
    next = `${next.slice(0, from)}, "${call.key}"${next.slice(to)}`;
  }
  return next;
}
