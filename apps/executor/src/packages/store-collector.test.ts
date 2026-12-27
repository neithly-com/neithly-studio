import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, stat, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { promisify } from "node:util";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { collect, packageFolder, type CollectorHost } from "#src/packages/store-collector";

const run = promisify(execFile);
const DAY = 24 * 60 * 60_000;

describe("the packages of the shared store that no project reaches", () => {
  let root: string;
  let store: string;
  const host: CollectorHost = {
    command: async (bin, args, cwd) => run(bin, args, { cwd }),
    remove: async (paths) => {
      for (const path of paths) await rm(path, { recursive: true, force: true });
    },
  };

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "collector-"));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  /** A package folder with one file, hard linked into `files` as pnpm does. */
  async function pack(scope: string, name: string, hash: string, age = 3 * DAY) {
    const folder = join(store, "links", scope, name, "1.0.0", hash);
    await mkdir(join(folder, "node_modules", name), { recursive: true });
    const file = join(store, "files", `${name}-${hash}`);
    await mkdir(join(store, "files"), { recursive: true });
    await writeFile(file, name);
    await run("ln", [file, join(folder, "node_modules", name, "index.js")]);
    const date = new Date(Date.now() - age);
    await utimes(folder, date, date);
    await utimes(file, date, date);
    return folder;
  }

  /** `from/node_modules/<name>` as a link to the package folder, as pnpm writes it. */
  async function link(modules: string, name: string, folder: string) {
    await mkdir(modules, { recursive: true });
    await symlink(relative(modules, join(folder, "node_modules", name)), join(modules, name));
  }

  it("finds the folder of a package from a path inside it, and nothing outside", () => {
    const links = "/s/links";
    expect(packageFolder(links, "/s/links/@/zod/4.1.5/abc/node_modules/zod")).toBe(
      "/s/links/@/zod/4.1.5/abc",
    );
    expect(packageFolder(links, "/s/links/@/zod")).toBeUndefined();
    expect(packageFolder(links, "/elsewhere/zod")).toBeUndefined();
  });

  it("keeps what a project or a package reaches, removes the rest once old, frees its files", async () => {
    store = join(root, "store");
    const used = await pack("@", "used", "h1");
    const dependency = await pack("@", "dependency", "h2");
    const orphan = await pack("@", "orphan", "h3");
    const fresh = await pack("@", "fresh", "h4", 60_000);
    await link(join(used, "node_modules"), "dependency", dependency);
    const home = join(root, "p1");
    await link(join(home, "work", "main", "node_modules"), "used", used);

    const done = await collect(store, [home], host, DAY);

    expect(done).toEqual({ packages: 1, kept: 3 });
    expect(await stat(used).then(() => true)).toBe(true);
    expect(await stat(dependency).then(() => true)).toBe(true);
    expect(await stat(fresh).then(() => true)).toBe(true);
    await expect(stat(orphan)).rejects.toThrow("ENOENT");
    // Its file, which only the store held now, goes; the others stay.
    expect((await readdir(join(store, "files"))).sort()).toEqual([
      "dependency-h2",
      "fresh-h4",
      "used-h1",
    ]);
    // Nothing is left of the emptied folders of its name.
    await expect(stat(join(store, "links", "@", "orphan"))).rejects.toThrow("ENOENT");
  });

  /** A project's view of the store, as the tool makes it: `.store-view/v11/links` links to the store. */
  async function view(home: string) {
    const folder = join(home, ".store-view", "v11");
    await mkdir(folder, { recursive: true });
    await symlink(join(store, "links"), join(folder, "links"));
    return join(folder, "links");
  }

  it("keeps what a node_modules reaches through the view of its project", async () => {
    store = join(root, "store-view");
    const used = await pack("@", "used", "h1");
    const dependency = await pack("@", "dependency", "h2");
    const orphan = await pack("@", "orphan", "h3");
    await link(join(used, "node_modules"), "dependency", dependency);
    const home = join(root, "p-view");
    const viewed = await view(home);
    // The link goes through the view, not to the store, as pnpm writes it with the view as store.
    const modules = join(home, "work", "main", "node_modules");
    await mkdir(modules, { recursive: true });
    await symlink(
      relative(modules, join(viewed, "@", "used", "1.0.0", "h1", "node_modules", "used")),
      join(modules, "used"),
    );

    const done = await collect(store, [home], host, DAY);

    expect(done).toEqual({ packages: 1, kept: 2 });
    expect(await stat(used).then(() => true)).toBe(true);
    expect(await stat(dependency).then(() => true)).toBe(true);
    await expect(stat(orphan)).rejects.toThrow("ENOENT");
  });

  it("removes nothing when a link through a view has a form it does not know", async () => {
    store = join(root, "store-odd");
    const orphan = await pack("@", "orphan", "h1");
    const home = join(root, "p-odd");
    const viewed = await view(home);
    const modules = join(home, "work", "main", "node_modules");
    await mkdir(modules, { recursive: true });
    // Points at the view's own folder, not at a package.
    await symlink(relative(modules, viewed), join(modules, "strange"));

    const done = await collect(store, [home], host, DAY);

    expect(done.packages).toBe(0);
    expect(done.skipped).toContain("strange");
    expect(await stat(orphan).then(() => true)).toBe(true);
  });

  it("removes nothing when projects installed through the store but none links to it", async () => {
    store = join(root, "store-none");
    const orphan = await pack("@", "orphan", "h1");
    const home = join(root, "p-none");
    await view(home);
    await mkdir(join(home, "work", "main", "node_modules", "plain"), {
      recursive: true,
    });

    const done = await collect(store, [home], host, DAY);

    expect(done.packages).toBe(0);
    expect(done.skipped).toBeDefined();
    expect(await stat(orphan).then(() => true)).toBe(true);
  });

  it("removes everything old when no project has a node_modules", async () => {
    store = join(root, "store-empty");
    await pack("@", "a", "h1");
    await pack("@scope", "b", "h2");
    const done = await collect(store, [join(root, "nobody")], host, DAY);
    expect(done).toEqual({ packages: 2, kept: 0 });
  });

  it("stops before removing anything when a read fails for another reason than absence", async () => {
    store = join(root, "store-failing");
    const orphan = await pack("@", "orphan", "h1");
    // `home` is a file: readdir fails with ENOTDIR.
    const home = join(root, "p-file");
    await writeFile(home, "x");
    await expect(collect(store, [home], host, DAY)).rejects.toThrow("ENOTDIR");
    expect(await stat(orphan).then(() => true)).toBe(true);
  });

  it("finds a node_modules at any depth", async () => {
    store = join(root, "store-deep");
    const used = await pack("@", "used", "h1");
    const home = join(root, "p-deep");
    await link(join(home, "a", "b", "c", "d", "e", "f", "g", "node_modules"), "used", used);
    expect(await collect(store, [home], host, DAY)).toEqual({ packages: 0, kept: 1 });
  });
});
