import { randomBytes } from "node:crypto";
import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import { isMap, isScalar, parseDocument } from "yaml";

import type { Account } from "#src/command";

/**
 * One copy of the packages for every project (ADR 0094). pnpm's global virtual store keeps the
 * packages in one folder and makes the `node_modules` of a project only links into it. Nobody
 * but the tool writes there: a system user of its own installs the lockfile of a project in a
 * scratch folder, from the server's registry, with no script and no pnpmfile; the project's own
 * user then installs offline from a view of the store, a folder of its own that holds a private
 * copy of the index and links to the packages, which it can read and not write.
 *
 * Any step that does not work (a package with a script to run, a dependency from a file or a
 * link, a lockfile out of date) leaves the install to the project's own store, as before.
 */

/** What the scratch folder gets of the project: the files that say what is installed. */
const MAX_FILES = 2_000;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_DEPTH = 8;
const SKIPPED = new Set(["node_modules", ".git", "dist", "build", ".turbo", ".next"]);

/**
 * The settings of `pnpm-workspace.yaml` the lockfile depends on, and no other: a project does not
 * choose the store, the registry, the hooks or the linker of an install the store user runs.
 */
const WORKSPACE_KEYS = [
  "packages",
  "catalog",
  "catalogs",
  "overrides",
  "packageExtensions",
  "autoInstallPeers",
  "excludeLinksFromLockfile",
  "peersSuffixMaxLength",
];

export interface StoreRun {
  exitCode: number;
  output: string;
}

/** What the store needs of the executor: its commands, its users and its folders. */
export interface StoreHost {
  /** The system user of the store; undefined when the commands do not run as users. */
  account(): Promise<Account>;
  /** pnpm in `cwd`, as `account`. */
  pnpm(
    cwd: string,
    account: Account,
    home: string,
    args: string[],
    signal?: AbortSignal,
  ): Promise<StoreRun>;
  /** Makes a folder and what is in it the account's, closed to every other user. */
  own(path: string, account: Account): Promise<void>;
  /** Removes folders, as the account. */
  remove(paths: string[], cwd: string, account: Account): Promise<void>;
}

/** An install that links what its lockfile holds, and may be served from the store. */
export function linksOnly(options: string[]) {
  return !options.some((option) => ["--lockfile-only", "--no-frozen-lockfile"].includes(option));
}

/** The text of `pnpm-workspace.yaml` kept to what the lockfile depends on. */
export function sanitizedWorkspace(text: string): string | undefined {
  const document = parseDocument(text, { merge: false, uniqueKeys: false });
  if (document.errors.length > 0 || !isMap(document.contents)) return undefined;
  const kept = document.contents.items.filter(
    (entry) => isScalar(entry.key) && WORKSPACE_KEYS.includes(String(entry.key.value)),
  );
  document.contents.items = kept;
  return document.toString();
}

export class SharedStore {
  constructor(
    /** The folder of the store: its packages, its index and its scratch folders. */
    readonly dir: string,
    private readonly registry: string,
    private readonly host: StoreHost,
  ) {}

  /** The folder pnpm calls the store: `files`, `links` and the index are under its `v11`. */
  private get packages() {
    return join(this.dir, "packages");
  }

  /**
   * Makes the user of the store again in a new container, with the numbers that own its folder.
   * Nothing when the store has never been filled.
   */
  async restore() {
    try {
      await lstat(this.dir);
    } catch {
      return;
    }
    await this.host.account();
  }

  /** Makes the folders of the store, its user's. Called before a first fill. */
  async prepare() {
    // The folder first: the user of the store takes the numbers that own it.
    await mkdir(this.dir, { recursive: true });
    const account = await this.host.account();
    await mkdir(join(this.packages, "v11"), { recursive: true });
    await mkdir(join(this.dir, "scratch"), { recursive: true });
    await this.host.own(this.dir, account);
    return account;
  }

  /**
   * Installs the lockfile of the folder into the store, as its user. False when it cannot be done
   * the safe way: the install is then the project's own.
   */
  async fill(work: string, signal?: AbortSignal): Promise<boolean> {
    const account = await this.prepare();
    const scratch = join(this.dir, "scratch", randomBytes(8).toString("hex"));
    try {
      await mkdir(scratch, { recursive: true });
      if (!(await this.copyManifests(work, scratch))) return false;
      await writeFile(join(scratch, ".npmrc"), `registry=${this.registry}\n`, { flag: "wx" });
      await this.host.own(scratch, account);
      const done = await this.host.pnpm(
        scratch,
        account,
        this.dir,
        [
          "install",
          "--frozen-lockfile",
          "--ignore-scripts",
          "--ignore-pnpmfile",
          "--registry",
          this.registry,
          "--config.enableGlobalVirtualStore=true",
          "--store-dir",
          this.packages,
        ],
        signal,
      );
      return done.exitCode === 0;
    } finally {
      await this.host.remove([scratch], this.dir, account).catch(() => undefined);
      await rm(scratch, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /**
   * The folder a project gives pnpm as its store: a copy of the index and links to the packages
   * of the store, all the project user's own, so that it can write nothing of the store's.
   */
  async view(home: string, account: Account) {
    const view = join(home, ".store-view");
    const root = join(view, "v11");
    await mkdir(join(root, "projects"), { recursive: true });
    try {
      await lstat(join(root, "index.db"));
    } catch {
      await copyFile(join(this.packages, "v11", "index.db"), join(root, "index.db"));
    }
    for (const name of ["files", "links"]) {
      const link = join(root, name);
      await rm(link, { recursive: true, force: true });
      await symlink(join(this.packages, "v11", name), link);
    }
    await this.host.own(view, account);
    return view;
  }

  /** The options an install gets to link from the view, offline. */
  static linkOptions(view: string) {
    return [
      "--offline",
      "--config.enableGlobalVirtualStore=true",
      // pnpm asks the registry for publication dates even offline; the store was filled by an
      // install that refused the versions younger than the delay.
      "--config.minimumReleaseAge=0",
      "--store-dir",
      view,
    ];
  }

  /**
   * Copies the manifests and the lockfile of a folder into the scratch folder: regular files only,
   * never a link, and no more than a project needs. False when there is no lockfile, or a file
   * is too large or the tree is too big.
   */
  private async copyManifests(work: string, scratch: string): Promise<boolean> {
    let files = 0;
    let bytes = 0;
    const copy = async (path: string, text: string) => {
      const target = join(scratch, relative(work, path));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, text, { flag: "wx" });
    };
    const lockfile = join(work, "pnpm-lock.yaml");
    const walk = async (folder: string, depth: number): Promise<boolean> => {
      if (depth > MAX_DEPTH) return true;
      for (const entry of await readdir(folder, { withFileTypes: true })) {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) {
          if (SKIPPED.has(entry.name)) continue;
          if (!(await walk(path, depth + 1))) return false;
          continue;
        }
        const wanted =
          entry.name === "package.json" ||
          (folder === work && ["pnpm-lock.yaml", "pnpm-workspace.yaml"].includes(entry.name));
        if (!wanted || !entry.isFile()) continue;
        const info = await lstat(path);
        files += 1;
        bytes += info.size;
        if (!info.isFile() || files > MAX_FILES || bytes > MAX_BYTES) return false;
        const text = await readFile(path, "utf8");
        if (path === join(work, "pnpm-workspace.yaml")) {
          const kept = sanitizedWorkspace(text);
          if (kept === undefined) return false;
          await copy(path, kept);
        } else {
          await copy(path, text);
        }
      }
      return true;
    };
    try {
      if (!(await lstat(lockfile)).isFile()) return false;
      return await walk(work, 0);
    } catch {
      return false;
    }
  }
}
