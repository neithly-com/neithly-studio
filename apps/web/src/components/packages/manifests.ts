/**
 * The manifests of a project's monorepo that hold packages (ADR 0089): the root, each application
 * and each shared package. Read as the editor reads any file, drafts aside: a package is added to
 * the committed manifest, in one commit.
 */
const MANIFEST = /^(?:(?:apps|packages)\/[A-Za-z0-9][A-Za-z0-9._-]*\/)?package\.json$/;

/** The folder a manifest is in: `.` for the root, else `apps/<name>` or `packages/<name>`. */
export function targetOf(path: string) {
  return path === "package.json" ? "." : path.slice(0, -"/package.json".length);
}

/** The manifests among the paths of a branch, the root first, then by name. */
export function manifestsOf(paths: readonly string[]) {
  return paths
    .filter((path) => MANIFEST.test(path))
    .toSorted((a, b) =>
      a === "package.json" ? -1 : b === "package.json" ? 1 : a.localeCompare(b),
    );
}

export interface Dependency {
  name: string;
  range: string;
  /** In `devDependencies`. */
  dev: boolean;
}

/** The dependencies a manifest names; a text that is not a manifest names none. */
export function dependenciesOf(text: string): Dependency[] {
  try {
    const manifest = JSON.parse(text) as Record<string, unknown>;
    const read = (key: string, dev: boolean) => {
      const block = manifest[key];
      if (typeof block !== "object" || block === null) return [];
      return Object.entries(block).flatMap(([name, range]) =>
        typeof range === "string" ? [{ name, range, dev }] : [],
      );
    };
    return [...read("dependencies", false), ...read("devDependencies", true)].toSorted((a, b) =>
      a.name.localeCompare(b.name),
    );
  } catch {
    return [];
  }
}

/** The version a range stands on, for a list: `^7.1.2` is 7.1.2, `workspace:*` is itself. */
export function versionOf(range: string) {
  return /^[\^~]?(\d[^\s]*)$/.exec(range)?.[1] ?? range;
}

export interface Importer {
  path: string;
  line: number;
}

const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");

/**
 * The files of a search for a package's name that really import it: `from "name"`, `import "name"`,
 * `import("name")`, `require("name")`, also a path under it (`name/sub`). A mention in a comment, a
 * string or a manifest is not one. Only the folder of the target is looked at: the root answers for
 * the whole project.
 */
export function importersOf(
  files: readonly { path: string; lines: readonly { line: number; text: string }[] }[],
  name: string,
  target: string,
): Importer[] {
  const way = new RegExp(
    `(?:\\bfrom\\s*|\\bimport\\s*\\(?\\s*|\\brequire\\s*\\(\\s*)["'\`]${escaped(name)}(?:/[^"'\`]*)?["'\`]`,
  );
  const inside = (path: string) => target === "." || path.startsWith(`${target}/`);
  return files.flatMap((file) => {
    if (!inside(file.path) || file.path.endsWith("package.json")) return [];
    const hit = file.lines.find((line) => way.test(line.text));
    return hit ? [{ path: file.path, line: hit.line }] : [];
  });
}
