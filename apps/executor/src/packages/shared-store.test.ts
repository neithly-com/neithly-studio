import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Account } from "#src/command";
import {
  linksOnly,
  sanitizedWorkspace,
  SharedStore,
  type StoreHost,
} from "#src/packages/shared-store";

const execFileAsync = promisify(execFile);

describe("what an install may get from the shared store", () => {
  it("serves the installs that only link what the lockfile holds", () => {
    expect(linksOnly([])).toBe(true);
    expect(linksOnly(["--frozen-lockfile", "--ignore-scripts"])).toBe(true);
    expect(linksOnly(["--lockfile-only", "--no-frozen-lockfile"])).toBe(false);
    expect(linksOnly(["--no-frozen-lockfile"])).toBe(false);
  });

  it("keeps of pnpm-workspace.yaml only what the lockfile depends on", () => {
    const kept = sanitizedWorkspace(
      [
        "packages:",
        "  - apps/*",
        "storeDir: /somewhere",
        "registry: http://elsewhere.test",
        "hooks: true",
        "nodeLinker: hoisted",
        "overrides:",
        "  left-pad: 1.3.0",
        "permissions:",
        "  esbuild:",
        "    build: true",
        "",
      ].join("\n"),
    )!;
    expect(kept).toContain("apps/*");
    expect(kept).toContain("left-pad");
    for (const dropped of ["storeDir", "registry", "hooks", "nodeLinker", "esbuild"]) {
      expect(kept).not.toContain(dropped);
    }
  });

  it("gives nothing for a file that is not YAML that can be read", () => {
    expect(sanitizedWorkspace("a: [")).toBeUndefined();
    expect(sanitizedWorkspace("- a\n- b\n")).toBeUndefined();
  });
});

describe("the files a project hands to the user of the store", () => {
  let root: string;
  const ran: string[][] = [];
  const scratched: string[][] = [];
  const commands: { bin: string; account: Account }[] = [];
  const host: StoreHost = {
    account: async () => undefined,
    pnpm: async (cwd, _account, _home, args) => {
      ran.push(args);
      scratched.push((await readdir(cwd, { recursive: true })).sort());
      return { exitCode: 0, output: "" };
    },
    command: async (bin, args, cwd, account) => {
      commands.push({ bin, account });
      await execFileAsync(bin, args, {
        cwd: (await stat(cwd).catch(() => undefined)) ? cwd : root,
      });
    },
    claim: async () => undefined,
    own: async () => undefined,
    remove: async () => undefined,
  };

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "shared-store-"));
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  async function work(files: Record<string, string>) {
    const folder = join(root, randomUUID());
    for (const [path, content] of Object.entries(files)) {
      await mkdir(join(folder, path, ".."), { recursive: true });
      await writeFile(join(folder, path), content);
    }
    return folder;
  }

  it("installs in a scratch folder, with no script, no pnpmfile and the server's registry", async () => {
    const store = new SharedStore(join(root, "store"), "http://registry.test", host);
    const folder = await work({
      "package.json": "{}",
      "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
      "apps/api/package.json": "{}",
      "apps/api/src/secret.ts": "export {};",
      ".npmrc": "registry=http://project.test\n",
    });
    expect(await store.fill(folder, { account: undefined })).toBe(true);
    const args = ran.at(-1)!;
    expect(args).toEqual(
      expect.arrayContaining([
        "--frozen-lockfile",
        "--ignore-scripts",
        "--ignore-pnpmfile",
        "http://registry.test",
      ]),
    );
    expect(args).not.toContain("http://project.test");
    // The scratch folder is gone, and held no source file.
    expect(await readdir(join(root, "store", "scratch"))).toEqual([]);
  });

  it("leaves the install to the project when the lockfile is a link or missing", async () => {
    const store = new SharedStore(join(root, "store"), "http://registry.test", host);
    const without = await work({ "package.json": "{}" });
    expect(await store.fill(without, { account: undefined })).toBe(false);

    const linked = await work({ "package.json": "{}" });
    await writeFile(join(root, "elsewhere.yaml"), "lockfileVersion: '9.0'\n");
    await symlink(join(root, "elsewhere.yaml"), join(linked, "pnpm-lock.yaml"));
    expect(await store.fill(linked, { account: undefined })).toBe(false);
  });

  it("makes for a project a view of its own: a private index and links to the packages", async () => {
    const store = new SharedStore(join(root, "store"), "http://registry.test", host);
    await store.prepare();
    await writeFile(join(root, "store", "packages", "v11", "index.snapshot.db"), "index");
    await mkdir(join(root, "store", "packages", "v11", "files"), { recursive: true });
    await mkdir(join(root, "store", "packages", "v11", "links"), { recursive: true });
    const home = join(root, "home");
    const view = await store.view(home, undefined);
    expect(await readlink(join(view, "v11", "links"))).toBe(
      join(root, "store", "packages", "v11", "links"),
    );
    expect((await readdir(join(view, "v11"))).sort()).toEqual([
      "files",
      "index.db",
      "links",
      "projects",
    ]);
  });

  it("takes no link, no pipe and no file swapped for one from the project's tree", async () => {
    const store = new SharedStore(join(root, "store"), "http://registry.test", host);
    const folder = await work({
      "package.json": "{}",
      "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    });
    await writeFile(join(root, "outside.json"), '{"secret":true}');
    await mkdir(join(folder, "apps/api"), { recursive: true });
    await symlink(join(root, "outside.json"), join(folder, "apps/api/package.json"));
    await execFileAsync("mkfifo", [join(folder, "apps/fifo-package.json")]);
    expect(await store.fill(folder, { account: undefined })).toBe(true);
    // What pnpm saw in the scratch folder: the lockfile and the one regular manifest.
    expect(scratched.at(-1)).toEqual([".npmrc", "package.json", "pnpm-lock.yaml"]);
  });

  it("runs what touches the folder of a project as the user of that project", async () => {
    const store = new SharedStore(join(root, "store"), "http://registry.test", host);
    await store.prepare();
    await writeFile(join(root, "store", "packages", "v11", "index.snapshot.db"), "index");
    await mkdir(join(root, "store", "packages", "v11", "files"), { recursive: true });
    await mkdir(join(root, "store", "packages", "v11", "links"), { recursive: true });
    const account = { uid: 4242, gid: 4242 } as unknown as Account;
    commands.length = 0;
    // `.store-view` is a link the project's code put there: the commands stay the user's.
    const home = join(root, "linked-home");
    await mkdir(home, { recursive: true });
    await store.view(home, account).catch(() => undefined);
    expect(commands.length).toBeGreaterThan(0);
    expect(commands.every((command) => command.account === account)).toBe(true);
  });

  it("cleans only when no install runs, and holds the next installs while it does", async () => {
    const store = new SharedStore(join(root, "store-lock"), "http://registry.test", host);
    await store.prepare();
    const order: string[] = [];
    let release: () => void = () => undefined;
    const running = store.installing(async () => {
      order.push("install 1 starts");
      await new Promise<void>((resolve) => (release = resolve));
      order.push("install 1 ends");
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const cleaning = store.clean([], 0).then(() => order.push("cleaned"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    const next = store.installing(async () => void order.push("install 2"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(order).toEqual(["install 1 starts"]);
    release();
    await Promise.all([running, cleaning, next]);
    expect(order).toEqual(["install 1 starts", "install 1 ends", "cleaned", "install 2"]);
    // One cleaning at a time.
    const first = store.clean([], 0);
    expect(await store.clean([], 0)).toBeUndefined();
    await first;
  });

  it("removes at the cleaning the scratch folders a cut left, and only the old ones", async () => {
    const removed: string[] = [];
    const store = new SharedStore(join(root, "store-scratch"), "http://registry.test", {
      ...host,
      remove: async (paths) => void removed.push(...paths),
    });
    await store.prepare();
    const scratch = join(root, "store-scratch", "scratch");
    await mkdir(join(scratch, "cut"));
    await mkdir(join(scratch, "cut-clean"));
    await mkdir(join(scratch, "running"));
    const old = new Date(Date.now() - 3 * 24 * 60 * 60_000);
    await utimes(join(scratch, "cut"), old, old);
    await utimes(join(scratch, "cut-clean"), old, old);

    await store.clean([], 24 * 60 * 60_000);

    expect(removed.sort()).toEqual([join(scratch, "cut"), join(scratch, "cut-clean")]);
  });

  it("makes the index of a view again at each install, from the last snapshot", async () => {
    const store = new SharedStore(join(root, "store-index"), "http://registry.test", host);
    await store.prepare();
    const shared = join(root, "store-index", "packages", "v11");
    for (const name of ["files", "links"]) await mkdir(join(shared, name), { recursive: true });
    const home = join(root, "home-index");
    await mkdir(home, { recursive: true });
    await writeFile(join(shared, "index.snapshot.db"), "one");
    await store.view(home, undefined);
    // Another project's fill added packages to the store: the next view must see them.
    await writeFile(join(shared, "index.snapshot.db"), "two");
    await store.view(home, undefined);
    expect(await readFile(join(home, ".store-view", "v11", "index.db"), "utf8")).toBe("two");
  });

  it("fills one at a time, so that the snapshot of the index is never torn by a second fill", async () => {
    let running = 0;
    let most = 0;
    const slow: StoreHost = {
      ...host,
      pnpm: async () => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 20));
        running -= 1;
        return { exitCode: 0, output: "" };
      },
    };
    const store = new SharedStore(join(root, "store-serial"), "http://registry.test", slow);
    const folders = await Promise.all(
      [1, 2, 3].map(() =>
        work({ "package.json": "{}", "pnpm-lock.yaml": "lockfileVersion: '9.0'\n" }),
      ),
    );
    const done = await Promise.all(
      folders.map((folder) => store.fill(folder, { account: undefined })),
    );
    expect(done).toEqual([true, true, true]);
    expect(most).toBe(1);
  });

  it("fails a fill whose snapshot fails, and lets the next one run", async () => {
    let failing = true;
    const broken: StoreHost = {
      ...host,
      command: async (bin, args, cwd, account) => {
        if (failing && args.includes("-e") && args.some((arg) => arg.includes("VACUUM"))) {
          throw new Error("snapshot failed");
        }
        return host.command(bin, args, cwd, account);
      },
    };
    const store = new SharedStore(join(root, "store-broken"), "http://registry.test", broken);
    const folder = await work({
      "package.json": "{}",
      "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    });
    await expect(store.fill(folder, { account: undefined })).rejects.toThrow("snapshot failed");
    failing = false;
    expect(await store.fill(folder, { account: undefined })).toBe(true);
  });
});
