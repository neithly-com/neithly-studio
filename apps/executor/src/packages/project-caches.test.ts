import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { cachesOf } from "#src/packages/project-caches";

describe("what a project linked from the shared store can lose", () => {
  let home: string;

  const make = async (...folders: string[]) => {
    for (const folder of folders) await mkdir(join(home, folder), { recursive: true });
  };

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "executor-caches-"));
  });

  afterEach(() => rm(home, { recursive: true, force: true }));

  it("is what pnpm kept of the registry, and nothing else of its cache", async () => {
    await make(".store-view", ".pnpm-store", ".cache/other/v1/metadata");
    await make(".cache/pnpm/v12/metadata/registry", ".cache/pnpm/v12/metadata-full");
    await make(".cache/pnpm/v11/runtime-shasums", ".cache/pnpm/gvs-layout");

    const paths = await cachesOf(home, false);

    expect(paths.toSorted()).toEqual([
      join(home, ".cache/pnpm/v12/metadata"),
      join(home, ".cache/pnpm/v12/metadata-full"),
    ]);
  });

  it("is also the store it had before, when asked", async () => {
    await make(".store-view", ".pnpm-store");

    expect(await cachesOf(home, true)).toEqual([join(home, ".pnpm-store")]);
  });

  it("is nothing for a project with no view, nor for one with no folder", async () => {
    await make(".pnpm-store", ".cache/pnpm/v12/metadata");

    expect(await cachesOf(home, true)).toEqual([]);
    expect(await cachesOf(join(home, "absent"), true)).toEqual([]);
  });
});
