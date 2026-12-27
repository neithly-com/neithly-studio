import type { Changes } from "../changes";
import { KEPT_IN_PACKAGE } from "../event-files";
import type { Lock } from "../lock";
import { goneServices, unreadServices } from "../lock-services";
import { messageText } from "../messages";
import { dependenciesOf, withDependencies, withoutDependencies } from "../project-changes";
import { isCalled, PUBLIC_FILE, sharedImports } from "./imports";
import { type ExtensionLink, LINKS_FILE, linksText } from "./links";
import { sharedBy } from "./shared-by";

/**
 * Links the extensions to those they import (ADR 0109): their packages in each `package.json`, and
 * for the optional ones the file that says which are there. Written again for all of them, since
 * adding or removing one changes the links of another, whose own code stays as it is. Gives what
 * no link can satisfy.
 */
export function linkExtensions(changes: Changes, lock: Lock): string[] {
  const problems: string[] = [];
  const keyOf = (id: string) => id.replace("/", "--");
  const codeOf = (key: string) =>
    Object.fromEntries(
      (lock.extensions[key]?.files ?? [])
        .filter((file) => /\.tsx?$/.test(file))
        .flatMap((file) => {
          const text = changes.get(`packages/${key}/${file}`);
          return text === undefined ? [] : [[file, text] as const];
        }),
    );
  const shared = new Map<string, ReturnType<typeof sharedBy>>();
  const links = new Map<string, string[]>();
  for (const [key, locked] of Object.entries(lock.extensions)) {
    const imports = Object.values(codeOf(key)).flatMap(sharedImports);
    const there = [
      ...new Set(imports.map(({ id }) => keyOf(id)).filter((other) => other in lock.extensions)),
    ];
    links.set(key, there);
    for (const { id, optional, names } of imports) {
      const other = lock.extensions[keyOf(id)];
      if (other === undefined) {
        if (!optional) {
          problems.push(messageText({ code: "missingExtension", name: locked.id, needed: id }));
        }
        continue;
      }
      if (!shared.has(id)) shared.set(id, sharedBy(codeOf(keyOf(id))));
      const given = shared.get(id);
      if (given === undefined) {
        problems.push(messageText({ code: "sharesNothing", name: locked.id, needed: id }));
        continue;
      }
      for (const name of names.filter((each) => !given.has(each))) {
        problems.push(
          messageText({
            code: "notShared",
            name: locked.id,
            function: name,
            needed: id,
            version: other.version,
          }),
        );
      }
    }

    const linksPath = `packages/${key}/${LINKS_FILE}`;
    const text = linksText(optionalOf(codeOf(key), (id) => keyOf(id) in lock.extensions));
    if (text !== null || changes.get(linksPath) !== undefined) changes.set(linksPath, text);
    linkPackage(changes, key, there);
  }
  return [
    ...new Set([
      ...problems,
      ...importLoops(lock, links),
      ...unreadServices(changes, lock),
      ...goneServices(lock),
    ]),
  ];
}

/**
 * The files `linkExtensions` reads of the extensions of a project, beside those of the ones that
 * change: the package of each (what one needs stays in the application), and the code of what shares
 * functions and of what may import some. What is kept of a former version may, though the lock says
 * the relations of the new one only.
 */
export const sharingFiles = (lock: Lock) =>
  Object.entries(lock.extensions).flatMap(([key, { files, requires, integrates }]) => [
    `packages/${key}/package.json`,
    ...(files.some((file) => file === PUBLIC_FILE || file.startsWith(KEPT_IN_PACKAGE)) ||
    [...(requires ?? []), ...(integrates ?? [])].length > 0
      ? [...files.filter((file) => /\.tsx?$/.test(file)), LINKS_FILE].map(
          (file) => `packages/${key}/${file}`,
        )
      : []),
  ]);

/** The optional extensions of a code, each with what it takes from it. */
function optionalOf(
  code: Readonly<Record<string, string>>,
  isInstalled: (id: string) => boolean,
): ExtensionLink[] {
  const found = new Map<string, Map<string, boolean>>();
  for (const text of Object.values(code)) {
    for (const { id, optional, names } of sharedImports(text)) {
      if (!optional) continue;
      const taken = found.get(id) ?? new Map<string, boolean>();
      for (const name of names) taken.set(name, (taken.get(name) ?? false) || isCalled(name, text));
      found.set(id, taken);
    }
  }
  return [...found].map(([id, taken]) => ({
    id,
    installed: isInstalled(id),
    names: [...taken].map(([name, called]) => ({ name, called })),
  }));
}

/** Gives the package of the extension `key` those of the extensions `others`, and no other. */
function linkPackage(changes: Changes, key: string, others: readonly string[]) {
  const path = `packages/${key}/package.json`;
  const manifest = changes.get(path);
  if (manifest === undefined) return;
  const linked = Object.keys(dependenciesOf((file) => changes.get(file), key)).filter((name) =>
    /^@repo\/.+--/.test(name),
  );
  const wanted = others.map((other) => `@repo/${other}`);
  const stale = linked.filter((name) => !wanted.includes(name));
  const missing = wanted.filter((name) => !linked.includes(name));
  if (stale.length + missing.length === 0) return;
  changes.set(
    path,
    withDependencies(
      withoutDependencies(manifest, stale),
      Object.fromEntries(missing.map((name) => [name, "workspace:*"])),
    ),
  );
}

/** The extensions that import each other, even where they do without: no build could order them. */
function importLoops(lock: Lock, links: ReadonlyMap<string, readonly string[]>) {
  const done = new Set<string>();
  const loops: string[] = [];
  const visit = (key: string, path: readonly string[]) => {
    if (path.includes(key)) {
      const loop = [...path.slice(path.indexOf(key)), key].map(
        (each) => lock.extensions[each]?.id ?? each,
      );
      loops.push(messageText({ code: "cycle", loop: loop.join(" → ") }));
      return;
    }
    if (done.has(key)) return;
    for (const next of links.get(key) ?? []) visit(next, [...path, key]);
    done.add(key);
  };
  for (const key of links.keys()) visit(key, []);
  return loops;
}
