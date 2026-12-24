import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runCommand } from "#src/command";
import { holdsRepository, moveRepository, repositoryDir } from "#src/repository-home";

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

/** A repository as the executor made them before, in the folder of its project. */
async function made(project: string) {
  const dir = join(root, project, "repo.git");
  await git(["init", "--bare", "--initial-branch=main", dir]);
  return dir;
}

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

  it("keeps the history and the branches, and nothing that leads git elsewhere", async () => {
    const project = "2f8b3c1e-2a4d-4b6f-8c9e-1a2b3c4d5e6f";
    const before = await made(project);
    const tree = await runCommand("git", [`--git-dir=${before}`, "mktree"], {
      cwd: root,
      timeoutMs: 30_000,
      input: "",
    });
    const commit = await git([
      `--git-dir=${before}`,
      "-c",
      "user.name=Ada",
      "-c",
      "user.email=ada@example.com",
      "commit-tree",
      tree.stdout.toString().trim(),
      "-m",
      "first",
    ]);
    const sha = commit.stdout.toString().trim();
    await git([`--git-dir=${before}`, "update-ref", "refs/heads/main", sha]);
    await writeFile(join(before, "commondir"), "/elsewhere\n");
    await writeFile(join(before, "objects", "info", "alternates"), "/elsewhere\n");
    await symlink(root, join(before, "refs", "linked"), "junction");

    expect(await moveRepository(root, project, runCommand)).toBe(true);

    const after = repositoryDir(root, project);
    const { stdout } = await git([`--git-dir=${after}`, "log", "--format=%s", "main"]);
    expect(stdout.toString().trim()).toBe("first");
    expect(existsSync(join(after, "commondir"))).toBe(false);
    expect(existsSync(join(after, "objects", "info", "alternates"))).toBe(false);
    expect(existsSync(join(after, "refs", "linked"))).toBe(false);
    expect(existsSync(join(after, "hooks"))).toBe(false);
  });

  it("drops an address of a remote the tool would not have written", async () => {
    const project = "3f8b3c1e-2a4d-4b6f-8c9e-1a2b3c4d5e6f";
    const before = await made(project);
    await git(["config", "--file", join(before, "config"), "remote.origin.url", "/elsewhere"]);

    await moveRepository(root, project, runCommand);

    const config = await readFile(join(repositoryDir(root, project), "config"), "utf8");
    expect(config).not.toContain("elsewhere");
  });

  it("leaves in place a repository it cannot read", async () => {
    const project = "4f8b3c1e-2a4d-4b6f-8c9e-1a2b3c4d5e6f";
    const before = await made(project);
    await writeFile(join(before, "HEAD"), "nothing\n");

    await expect(moveRepository(root, project, runCommand)).rejects.toThrow(/HEAD/);
    expect(existsSync(before)).toBe(true);
    expect(await holdsRepository(root, project)).toBe(true);
    expect(existsSync(repositoryDir(root, project))).toBe(false);
  });
});
