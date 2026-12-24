import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  linksOnly,
  sanitizedWorkspace,
  SharedStore,
  type StoreHost,
} from "#src/packages/shared-store";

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
  const host: StoreHost = {
    account: async () => undefined,
    pnpm: async (_cwd, _account, _home, args) => {
      ran.push(args);
      return { exitCode: 0, output: "" };
    },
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
    expect(await store.fill(folder)).toBe(true);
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
    expect(await store.fill(without)).toBe(false);

    const linked = await work({ "package.json": "{}" });
    await writeFile(join(root, "elsewhere.yaml"), "lockfileVersion: '9.0'\n");
    await symlink(join(root, "elsewhere.yaml"), join(linked, "pnpm-lock.yaml"));
    expect(await store.fill(linked)).toBe(false);
  });

  it("makes for a project a view of its own: a private index and links to the packages", async () => {
    const store = new SharedStore(join(root, "store"), "http://registry.test", host);
    await store.prepare();
    await writeFile(join(root, "store", "packages", "v11", "index.db"), "index");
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
});
