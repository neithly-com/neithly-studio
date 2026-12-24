import type { Stats } from "node:fs";
import { lstat, readdir, readlink } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";

/**
 * Cleaning of the store the projects share (ADR 0095). `pnpm store prune` removes nothing of
 * `links/` for projects that are gone (tried with pnpm 12.16), so the tool does it from what the
 * projects hold: each package of the store lives in `links/<scope or @>/<name>/<version>/<hash>`,
 * a project's `node_modules` holds links into those folders, and those folders link to the ones
 * they depend on. What no project reaches, and is old enough not to be one a fill has just made
 * and no project linked yet, goes; then the files only the store held (`links` count 1: the
 * folders of `links/` hold the other names of the same files). The index needs no care: a package
 * it still lists whose files are gone is fetched again by the next fill (tried).
 */

/** The folders of a project where a `node_modules` is not looked for. */
const SKIPPED = new Set([".git", ".store-view", ".pnpm-store", "node_modules"]);

/**
 * Only a missing path is "nothing here". Any other failure (too many open files, an I/O error, a
 * refused read) stops the whole collection before it removes anything: a folder that could not be
 * read is not a folder that holds no link, and its packages would be removed.
 */
const absent = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

const names = (path: string) =>
  readdir(path).catch((error: unknown) => {
    if (absent(error)) return [] as string[];
    throw error;
  });

const entries = (path: string) =>
  readdir(path, { withFileTypes: true }).catch((error: unknown) => {
    if (absent(error)) return [];
    throw error;
  });

const status = (path: string): Promise<Stats | undefined> =>
  lstat(path).catch((error: unknown) => {
    if (absent(error)) return undefined;
    throw error;
  });

/** What the collector asks of the executor: the store user's commands, never the project's. */
export interface CollectorHost {
  /** A command as the store user, in `cwd`. */
  command(bin: string, args: string[], cwd: string): Promise<unknown>;
  /** Removes folders as the store user. */
  remove(paths: string[], cwd: string): Promise<void>;
}

/** `links/<scope>/<name>/<version>/<hash>` of a path under `links`, or undefined. */
export function packageFolder(links: string, path: string) {
  const parts = relative(links, path).split(sep);
  if (parts[0] === ".." || parts.length < 4 || parts.some((part) => part === "")) return undefined;
  return join(links, ...parts.slice(0, 4));
}

/** The package folders a folder of links (a `node_modules`) points at. Never follows a link. */
async function reached(links: string, modules: string) {
  const found: string[] = [];
  const look = async (folder: string, depth: number) => {
    for (const name of await names(folder)) {
      const path = join(folder, name);
      const info = await status(path);
      if (!info) continue;
      if (info.isSymbolicLink()) {
        const target = resolve(dirname(path), await readlink(path));
        const found1 = packageFolder(links, target);
        if (found1) found.push(found1);
      } else if (info.isDirectory() && depth < 2 && (name.startsWith("@") || name === ".pnpm")) {
        await look(path, depth + 1);
      }
    }
  };
  await look(modules, 0);
  return found;
}

/** The `node_modules` folders under a project's folder, without entering them. */
async function modulesUnder(folder: string): Promise<string[]> {
  const found: string[] = [];
  // A directory entry is never a link: the walk stays inside the project's folder.
  for (const entry of await entries(folder)) {
    if (!entry.isDirectory()) continue;
    if (entry.name === "node_modules") found.push(join(folder, entry.name));
    else if (!SKIPPED.has(entry.name)) {
      found.push(...(await modulesUnder(join(folder, entry.name))));
    }
  }
  return found;
}

/** Every `links/<scope>/<name>/<version>/<hash>` of the store. */
async function allPackages(links: string) {
  const found: string[] = [];
  const list = names;
  for (const scope of await list(links)) {
    for (const name of await list(join(links, scope))) {
      for (const version of await list(join(links, scope, name))) {
        for (const hash of await list(join(links, scope, name, version))) {
          found.push(join(links, scope, name, version, hash));
        }
      }
    }
  }
  return found;
}

export interface Collected {
  packages: number;
  kept: number;
}

/**
 * Removes the packages of the store no project reaches. `homes` are the folders of the projects;
 * `graceMs` keeps what is younger. The caller holds the store against installs meanwhile.
 */
export async function collect(
  store: string,
  homes: string[],
  host: CollectorHost,
  graceMs: number,
  now = Date.now(),
): Promise<Collected> {
  const links = join(store, "links");
  const live = new Set<string>();
  const queue: string[] = [];
  const take = (folders: string[]) => {
    for (const folder of folders) {
      if (!live.has(folder)) {
        live.add(folder);
        queue.push(folder);
      }
    }
  };
  for (const home of homes) {
    for (const modules of await modulesUnder(home)) take(await reached(links, modules));
  }
  // What a package depends on lives in its own `node_modules`, as links to the other folders.
  for (let folder = queue.pop(); folder !== undefined; folder = queue.pop()) {
    take(await reached(links, join(folder, "node_modules")));
  }
  const every = await allPackages(links);
  const gone: string[] = [];
  for (const folder of every) {
    if (live.has(folder)) continue;
    const info = await status(folder);
    if (info && now - info.mtimeMs >= graceMs) gone.push(folder);
  }
  for (let at = 0; at < gone.length; at += 200) {
    await host.remove(gone.slice(at, at + 200), store);
  }
  if (gone.length > 0) {
    const minutes = String(Math.max(1, Math.floor(graceMs / 60_000)));
    // Names only the store held: nothing else links them, so nothing links to what is removed.
    await host.command(
      "find",
      [join(store, "files"), "-type", "f", "-links", "1", "-mmin", `+${minutes}`, "-delete"],
      store,
    );
    await host.command(
      "find",
      [links, "-mindepth", "1", "-maxdepth", "3", "-type", "d", "-empty", "-delete"],
      store,
    );
  }
  return { packages: gone.length, kept: every.length - gone.length };
}
