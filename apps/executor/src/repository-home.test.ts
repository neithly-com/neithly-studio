import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runCommand } from "#src/command";
import { moveRepository, repositoryDir } from "#src/repository-home";

const id = "0f8b3c1e-2a4d-4b6f-8c9e-1a2b3c4d5e6f";
const other = "1f8b3c1e-2a4d-4b6f-8c9e-1a2b3c4d5e6f";

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "executor-repository-home-"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const git = (args: string[]) => runCommand("git", args, { cwd: root, timeoutMs: 30_000 });

describe("moveRepository", () => {
  it("moves the repository out of the project's folder, keeping only the address of its remote", async () => {
    const before = join(root, id, "repo.git");
    await git(["init", "--bare", "--initial-branch=main", before]);
    const set = (key: string, value: string) =>
      git(["config", "--file", join(before, "config"), key, value]);
    await set("remote.origin.url", "https://example.com/shop.git");
    await set("core.fsmonitor", "touch written-by-the-project");

    expect(await moveRepository(root, id, runCommand)).toBe(true);

    expect(existsSync(before)).toBe(false);
    const config = await readFile(join(repositoryDir(root, id), "config"), "utf8");
    expect(config).toContain("url = https://example.com/shop.git");
    expect(config).not.toContain("fsmonitor");
    const { stdout } = await git([`--git-dir=${repositoryDir(root, id)}`, "symbolic-ref", "HEAD"]);
    expect(stdout.toString().trim()).toBe("refs/heads/main");
    // Once: there is nothing left to move.
    expect(await moveRepository(root, id, runCommand)).toBe(false);
  });

  it("leaves a link put in the place of a repository", async () => {
    await mkdir(join(root, other));
    await writeFile(join(root, "elsewhere"), "");
    await symlink(repositoryDir(root, id), join(root, other, "repo.git"), "junction");

    expect(await moveRepository(root, other, runCommand)).toBe(false);
    expect(existsSync(repositoryDir(root, other))).toBe(false);
  });
});
