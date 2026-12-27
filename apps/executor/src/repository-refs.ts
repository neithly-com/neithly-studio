import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

// What a bare repository says of its branches, read from its files instead of by a `git` process:
// the console reads these at every page (the audit of 27 Dec: 50 to 60 ms for a read of a few
// hundred bytes, 6 to 9 `git` processes at once under 30 users). Nothing is kept between two
// reads: the refs are read from where git writes them, so a commit, a branch made or deleted,
// a fetch or a push from outside is seen by the next read. Anything this does not know (the
// `reftable` format, a symbolic ref, a file it cannot read) answers `undefined`, and the caller
// asks git as before.

const OBJECT = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;

/** The lines of `packed-refs`: the name of a ref, and its object. A missing file holds none. */
async function packedRefs(dir: string) {
  let text: string;
  try {
    text = await readFile(join(dir, "packed-refs"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Map<string, string>();
    throw error;
  }
  const refs = new Map<string, string>();
  for (const line of text.split("\n")) {
    // A comment (`# pack-refs with:`), or the peeled object of the line before (`^…`).
    if (line === "" || line.startsWith("#") || line.startsWith("^")) continue;
    const [object, name] = line.split(" ");
    if (name !== undefined && object !== undefined && OBJECT.test(object)) refs.set(name, object);
  }
  return refs;
}

/** Whether git keeps this repository's refs as files: not in the `reftable` format. */
async function filesBackend(dir: string) {
  try {
    await stat(join(dir, "reftable"));
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

/**
 * The commit a branch points to, null when there is no such branch, `undefined` when this cannot
 * say. `name` is a branch name already checked (`branchName`): no `..`, no leading `.`.
 */
export async function readHead(dir: string, name: string): Promise<string | null | undefined> {
  try {
    if (!(await filesBackend(dir))) return undefined;
    // The loose ref first: a ref packed and then moved is loose, and its loose file is the newer.
    try {
      const loose = (await readFile(join(dir, "refs", "heads", name), "utf8")).trim();
      return OBJECT.test(loose) ? loose : undefined;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      // `a/b` while `a` is a branch: git refuses both, the file is not there either.
      if (code !== "ENOENT" && code !== "ENOTDIR" && code !== "EISDIR") return undefined;
    }
    return (await packedRefs(dir)).get(`refs/heads/${name}`) ?? null;
  } catch {
    return undefined;
  }
}

/** Every branch with its commit, by name; `undefined` when this cannot say. */
export async function readBranches(
  dir: string,
): Promise<{ name: string; head: string }[] | undefined> {
  try {
    if (!(await filesBackend(dir))) return undefined;
    // Loose first, as git reads them (and `readHead`): `git pack-refs --prune` writes the new
    // `packed-refs` and then removes the loose files, so what was loose and is gone by the time
    // it is read is in the `packed-refs` read after. The other order loses a branch being packed.
    const heads = new Map<string, string>();
    const walk = async (relative: string): Promise<boolean> => {
      let entries;
      try {
        entries = await readdir(join(dir, "refs", "heads", relative), { withFileTypes: true });
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT";
      }
      for (const entry of entries) {
        const name = relative === "" ? entry.name : `${relative}/${entry.name}`;
        if (entry.isDirectory()) {
          if (!(await walk(name))) return false;
        } else if (entry.isFile()) {
          // A lock file of a ref being written is not a branch.
          if (entry.name.endsWith(".lock")) continue;
          let object: string;
          try {
            object = (await readFile(join(dir, "refs", "heads", name), "utf8")).trim();
          } catch (error) {
            // Packed or deleted since the listing: `packed-refs` below says which.
            if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
            return false;
          }
          if (!OBJECT.test(object)) return false;
          heads.set(name, object);
        } else return false;
      }
      return true;
    };
    if (!(await walk(""))) return undefined;
    // The loose ref is the newer of the two: a packed line is added only where there is none.
    for (const [ref, object] of await packedRefs(dir)) {
      if (!ref.startsWith("refs/heads/")) continue;
      const name = ref.slice("refs/heads/".length);
      if (!heads.has(name)) heads.set(name, object);
    }
    // As `git for-each-ref` lists them: by name.
    return [...heads]
      .map(([name, head]) => ({ name, head }))
      .toSorted((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  } catch {
    return undefined;
  }
}

/** The branch `HEAD` names, `undefined` when it is not a plain `ref: refs/heads/…` line. */
export async function readDefaultBranch(dir: string): Promise<string | undefined> {
  try {
    const head = (await readFile(join(dir, "HEAD"), "utf8")).trim();
    const match = /^ref: refs\/heads\/(.+)$/.exec(head);
    return match?.[1];
  } catch {
    return undefined;
  }
}

/** A small memory of what is a pure function of a commit, the oldest forgotten first. */
export class CommitMemory<V> {
  private readonly kept = new Map<string, V>();
  constructor(private readonly max: number) {}

  get(key: string): V | undefined {
    const value = this.kept.get(key);
    if (value === undefined) return undefined;
    // Used now: moved to the end of the line.
    this.kept.delete(key);
    this.kept.set(key, value);
    return value;
  }

  set(key: string, value: V) {
    this.kept.delete(key);
    this.kept.set(key, value);
    while (this.kept.size > this.max) this.kept.delete(this.kept.keys().next().value!);
  }
}
