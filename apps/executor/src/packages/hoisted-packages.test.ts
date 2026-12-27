import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { nodeEnvironment } from "./hoisted-packages";

const run = promisify(execFile);

describe("what a package of the shared store finds without declaring it (ADR 0095)", () => {
  let root: string;
  let home: string;
  let work: string;

  async function write(path: string, content: string) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }

  /** A package in the store, reached from where a project links it. */
  async function stored(name: string, files: Record<string, string>, ...links: string[]) {
    const folder = join(root, "store", "v11", "links", "@", name, "1.0.0", "ab", "node_modules");
    await write(join(folder, name, "package.json"), JSON.stringify({ name, version: "1.0.0" }));
    for (const [path, content] of Object.entries(files)) {
      await write(join(folder, name, path), content);
    }
    for (const link of links) {
      await mkdir(dirname(join(work, link)), { recursive: true });
      await symlink(join(folder, name), join(work, link), "junction");
    }
  }

  /** Runs a file of the application with Node, as the executor runs a command of the project. */
  async function node(file: string) {
    const { stdout } = await run(process.execPath, [file], {
      cwd: join(work, "apps", "api"),
      env: { ...process.env, ...(await nodeEnvironment(home, "--max-old-space-size=512")) },
    });
    return stdout.trim();
  }

  beforeEach(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), "executor hoisted-")));
    home = join(root, "project");
    work = join(home, "work", "main");
    await mkdir(join(home, ".store-view"), { recursive: true });
    // As pnpm lays it out: the driver is hoisted, and only the application's own manifest names it.
    await stored("driver", { "index.js": "module.exports = 'found';" }, HOISTED);
    await stored(
      "tool",
      {
        "import.cjs": "import('driver').then((it) => console.log(it.default));",
        "require.cjs": "console.log(require('driver'));",
        "missing.cjs": "import('nowhere').catch((error) => console.log(error.message));",
      },
      "apps/api/node_modules/tool",
    );
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const HOISTED = "node_modules/.pnpm/node_modules/driver";

  it("finds what the project installed, by import and by require", async () => {
    expect(await node("node_modules/tool/import.cjs")).toBe("found");
    expect(await node("node_modules/tool/require.cjs")).toBe("found");
  });

  it("says which package asked for one that nobody installed", async () => {
    const said = await node("node_modules/tool/missing.cjs");
    expect(said).toContain("Cannot find package 'nowhere'");
    expect(said).toContain("missing.cjs");
  });

  it("keeps the refusal of a package it found, when the project has another version of it", async () => {
    const beside = join(root, "store", "v11", "links", "@", "tool", "1.0.0", "ab", "node_modules");
    await write(
      join(beside, "driver", "package.json"),
      JSON.stringify({ name: "driver", version: "2.0.0", exports: { ".": "./index.js" } }),
    );
    await write(
      join(beside, "tool", "closed.cjs"),
      "import('driver/index.js').then(() => console.log('found'), (error) => console.log(error.code));",
    );
    expect(await node("node_modules/tool/closed.cjs")).toBe("ERR_PACKAGE_PATH_NOT_EXPORTED");
  });

  it("leaves the project's own code without a package it does not declare", async () => {
    await write(join(work, "apps", "api", "main.mjs"), "await import('driver');");
    await expect(node("main.mjs")).rejects.toThrow("Cannot find package 'driver'");
  });

  it("changes nothing for a project with a store of its own", async () => {
    await rm(join(home, ".store-view"), { recursive: true });
    expect(await nodeEnvironment(home, "--max-old-space-size=512")).toEqual({
      NODE_OPTIONS: "--max-old-space-size=512",
    });
  });
});
