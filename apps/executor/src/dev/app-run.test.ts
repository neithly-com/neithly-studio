import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { APP_KINDS, type AppKind } from "@repo/extensions";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runOf, spawnOf } from "#src/dev/app-run";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "app-run-"));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

const NEST = {
  built: "dist/main.js",
  start: ["node", "dist/main.js"],
  migrate: { requires: "dist/migrate.js", command: ["node", "dist/migrate.js"] },
};

/** A guest kind, as an extension brings one: named by the manifest of its folders. */
const GUEST: AppKind = {
  id: "fastapi",
  label: "FastAPI",
  family: "api",
  language: "python",
  capabilities: ["admin"],
  run: { built: ".venv/pyvenv.cfg", start: ["uv", "run", "--no-sync", "python", "-m", "app"] },
};
const KINDS = [...APP_KINDS, GUEST];

describe("runOf", () => {
  it("runs an API of the tool as its kind says", async () => {
    await writeFile(
      join(folder, "package.json"),
      JSON.stringify({ dependencies: { "@nestjs/core": "12", "@repo/workflow": "workspace:*" } }),
    );
    expect(await runOf(folder, KINDS)).toEqual(NEST);
  });

  it("runs a guest kind its package.json names, as its extension says (ADR 0032)", async () => {
    await writeFile(
      join(folder, "package.json"),
      JSON.stringify({ "neithly-studio": { kind: "fastapi" } }),
    );
    expect(await runOf(folder, KINDS)).toEqual(GUEST.run);
  });

  it("does not run a guest whose extension is not installed", async () => {
    await writeFile(
      join(folder, "package.json"),
      JSON.stringify({ "neithly-studio": { kind: "fastapi" } }),
    );
    expect(await runOf(folder, APP_KINDS)).toBeUndefined();
  });

  it("does not run a folder whose kind it cannot tell: no manifest, or one that does not read", async () => {
    expect(await runOf(folder, KINDS)).toBeUndefined();
    await writeFile(join(folder, "package.json"), "{ not json");
    expect(await runOf(folder, KINDS)).toBeUndefined();
    await writeFile(join(folder, "package.json"), "[]");
    expect(await runOf(folder, KINDS)).toBeUndefined();
  });

  it("does not run a kind that does not run, as a site", async () => {
    await writeFile(join(folder, "package.json"), JSON.stringify({ dependencies: { vite: "8" } }));
    expect(await runOf(folder, KINDS)).toBeUndefined();
  });
});

describe("spawnOf", () => {
  it("starts `node` as the executor's own Node, under nice on Linux", () => {
    expect(spawnOf(["node", "dist/main.js"], true)).toEqual({
      command: "nice",
      args: ["-n", "10", process.execPath, "dist/main.js"],
    });
    expect(spawnOf(["node", "dist/main.js"], false)).toEqual({
      command: process.execPath,
      args: ["dist/main.js"],
    });
  });

  it("starts any other program as it is named", () => {
    expect(spawnOf(["uv", "run", "fastapi", "run"], false)).toEqual({
      command: "uv",
      args: ["run", "fastapi", "run"],
    });
  });
});
