import { type Lock, LOCK_FILE, lockText } from "./lock";

/** What an install, an update or a removal writes in a project, and its lock with it. */

/** The name of the lock before the rename: read, and replaced at the next change. */
export const OLD_LOCK_FILE = "nocode.extensions.json";
/** The script of a generated project that reads the lock, which a project keeps as it was made. */
const BOOTSTRAP = "scripts/bootstrap.ts";

/** The files of a project `saveLock` needs, beside the lock itself. */
export const LOCK_FILES = [LOCK_FILE, OLD_LOCK_FILE, BOOTSTRAP];

/** The text of the lock of a project, under either of its names. */
export const lockSource = (projectFile: (path: string) => string | undefined) =>
  projectFile(LOCK_FILE) ?? projectFile(OLD_LOCK_FILE);

export type Change = { path: string; content: string | null };

/** Changes kept by path: the last one written wins, as several steps may touch one file. */
export class Changes {
  private readonly byPath = new Map<string, string | null>();
  private readonly read: (path: string) => string | undefined;

  // Not a parameter property: check-project runs this file with Node, which only strips the types.
  constructor(read: (path: string) => string | undefined) {
    this.read = read;
  }

  /** The file as the changes so far leave it. */
  get(path: string) {
    if (this.byPath.has(path)) return this.byPath.get(path) ?? undefined;
    return this.read(path);
  }

  set(path: string, content: string | null) {
    if (content !== null && this.read(path) === content) this.byPath.delete(path);
    else this.byPath.set(path, content);
  }

  list(): Change[] {
    return [...this.byPath].map(([path, content]) => ({ path, content }));
  }
}

/**
 * Writes the lock under its name. A project made before the rename loses the old file, and its
 * bootstrap script, which reads the lock for the secrets of Local, is told the new name.
 */
export function saveLock(
  changes: Changes,
  projectFile: (path: string) => string | undefined,
  lock: Lock,
) {
  changes.set(LOCK_FILE, lockText(lock));
  if (projectFile(OLD_LOCK_FILE) === undefined) return;
  changes.set(OLD_LOCK_FILE, null);
  const bootstrap = changes.get(BOOTSTRAP);
  // A script that already knows the new name reads both: it is left as the tool wrote it.
  if (bootstrap !== undefined && !bootstrap.includes(LOCK_FILE)) {
    changes.set(BOOTSTRAP, bootstrap.replaceAll(OLD_LOCK_FILE, LOCK_FILE));
  }
}
