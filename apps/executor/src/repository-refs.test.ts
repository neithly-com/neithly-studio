import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runCommand } from "#src/command";
import { NotFound, Repository, gitPrefix, type Git } from "#src/repository";
import { readBranches, readDefaultBranch, readHead } from "#src/repository-refs";

// What the console reads of a repository at every page is read from its files, not by a `git`
// process, and kept by commit: whatever moves a branch, from the executor or from outside, the
// next read sees it (audit of 27 Dec, finding 2; docs/test-plan/keeping-the-repository-of-a-project.md).

let root: string;
let dir: string;
let processes = 0;

const git: Git = (args, options = {}) =>
  runCommand("git", [...gitPrefix(dir), ...args], { cwd: root, timeoutMs: 30_000, ...options });
/** git as the executor runs it, counting its processes. */
const counting: Git = (args, options) => {
  processes += 1;
  return git(args, options);
};
const text = async (args: string[], input?: string) =>
  (await git(args, input === undefined ? {} : { input })).stdout.toString().trim();

const IDENTITY = {
  GIT_AUTHOR_NAME: "Grace",
  GIT_AUTHOR_EMAIL: "grace@example.com",
  GIT_COMMITTER_NAME: "Grace",
  GIT_COMMITTER_EMAIL: "grace@example.com",
};

/** The tree of these files (paths with folders), by `git mktree`: no executor code. */
async function treeOf(files: Record<string, string>): Promise<string> {
  const lines: string[] = [];
  const folders = new Map<string, Record<string, string>>();
  for (const [path, content] of Object.entries(files)) {
    const [name, ...rest] = path.split("/");
    if (rest.length > 0) {
      folders.set(name!, { ...folders.get(name!), [rest.join("/")]: content });
      continue;
    }
    lines.push(`100644 blob ${await text(["hash-object", "-w", "--stdin"], content)}\t${name}`);
  }
  for (const [name, below] of folders) lines.push(`040000 tree ${await treeOf(below)}\t${name}`);
  return text(["mktree"], `${lines.join("\n")}\n`);
}

/** A commit holding these files, written the way a push from outside would. */
async function outsideCommit(files: Record<string, string>, parent?: string) {
  const tree = await treeOf(files);
  const { stdout } = await git(
    ["commit-tree", tree, ...(parent ? ["-p", parent] : []), "-m", "x"],
    {
      env: IDENTITY,
    },
  );
  return stdout.toString().trim();
}

/** What git says of the branches, to compare with what is read from the files. */
async function gitBranches() {
  const out = await text([
    "for-each-ref",
    "--format=%(refname:short)%00%(objectname)",
    "refs/heads",
  ]);
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name, head] = line.split("\0");
      return { name: name!, head: head! };
    });
}

async function same() {
  expect(await readBranches(dir)).toEqual(await gitBranches());
  for (const { name, head } of await gitBranches()) expect(await readHead(dir, name)).toBe(head);
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "refs-"));
  dir = join(root, "repo.git");
  await runCommand("git", ["init", "--bare", "--initial-branch=main", dir], {
    cwd: root,
    timeoutMs: 30_000,
  });
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe("the branches read from the files of the repository", () => {
  it("says what git says: none, loose, nested, packed, moved after packing, deleted", async () => {
    expect(await readBranches(dir)).toEqual([]);
    expect(await readHead(dir, "main")).toBeNull();
    const a = await outsideCommit({ "a.txt": "a" });
    const b = await outsideCommit({ "b.txt": "b" }, a);
    await git(["update-ref", "refs/heads/main", a]);
    await git(["update-ref", "refs/heads/feature/x/y", a]);
    await git(["update-ref", "refs/heads/dev", a]);
    await same();
    // Packed: the loose files are gone, `packed-refs` holds them.
    await git(["pack-refs", "--all", "--prune"]);
    await same();
    // A packed branch that moves is a loose file over the packed line.
    await git(["update-ref", "refs/heads/dev", b]);
    expect(await readHead(dir, "dev")).toBe(b);
    await same();
    // Deleted, loose over packed and packed alone.
    await git(["update-ref", "-d", "refs/heads/dev"]);
    expect(await readHead(dir, "dev")).toBeNull();
    await git(["update-ref", "-d", "refs/heads/feature/x/y"]);
    await same();
    expect(await readDefaultBranch(dir)).toBe("main");
  });

  it("loses no branch, nor its last move, while git packs the refs and moves them", async () => {
    // A copy: stopped in the middle, this test leaves nothing to those that follow.
    const racing = join(root, "racing.git");
    await cp(dir, racing, { recursive: true });
    const there = (args: string[], input?: string) =>
      runCommand("git", [...gitPrefix(racing), ...args], { cwd: root, timeoutMs: 30_000, input });
    // Many commits, and many branches, by one process: a process each takes longer than the test
    // has on a busy machine. Git writes nothing for a branch already there: a commit for each move.
    const commit = "commit refs/steps\ncommitter Grace <grace@example.com> 0 +0000\ndata 0\n\n";
    await there(["fast-import", "--quiet"], commit.repeat(31));
    const { stdout } = await there(["rev-list", "--reverse", "refs/steps"]);
    const steps = stdout.toString().trim().split("\n");
    expect(steps).toHaveLength(31);
    const names = Array.from({ length: 120 }, (_, index) => `race/b${index}`);
    const move = (step: number) =>
      there(
        ["update-ref", "--stdin"],
        names.map((name) => `update refs/heads/${name} ${steps[step]}\n`).join(""),
      );
    await move(0);
    // Readers run while `pack-refs --prune` and `update-ref` rewrite the same refs.
    const state = { working: true, reads: 0, step: 0 };
    const writer = (async () => {
      for (let step = 1; step < steps.length; step++) {
        await there(["pack-refs", "--all", "--prune"]);
        await move(step);
        state.step = step;
      }
    })().finally(() => {
      state.working = false;
    });
    const wrong: string[] = [];
    // On a busy machine, the writer may end before the readers had more than a few turns.
    while (state.working || state.reads <= 5) {
      const { step } = state;
      const isOld = (head: string | null) => steps.indexOf(head ?? "") < step;
      const seen = await readBranches(racing);
      state.reads += 1;
      const branches = seen?.filter((branch) => branch.name.startsWith("race/"));
      if (branches && branches.length !== names.length) wrong.push(`${branches.length} branches`);
      if (branches?.some(({ head }) => isOld(head))) wrong.push(`listed before step ${step}`);
      for (const name of [names[0]!, names[60]!, names[119]!]) {
        const head = await readHead(racing, name);
        if (head !== undefined && isOld(head)) wrong.push(`${name} before step ${step}`);
      }
    }
    await writer;
    expect(wrong).toEqual([]);
  });

  it("is not fooled by a lock file, a missing parent folder or a name under a branch", async () => {
    const a = await readHead(dir, "main");
    await writeFile(join(dir, "refs", "heads", "dev.lock"), `${a}\n`);
    expect((await readBranches(dir))?.map((branch) => branch.name)).toEqual(["main"]);
    await rm(join(dir, "refs", "heads", "dev.lock"));
    expect(await readHead(dir, "nothing/below")).toBeNull();
    expect(await readHead(dir, "main/below")).toBeNull();
  });

  it("leaves a repository it cannot read to git: `reftable`, a symbolic HEAD, a damaged ref", async () => {
    await mkdir(join(dir, "reftable"));
    expect(await readHead(dir, "main")).toBeUndefined();
    expect(await readBranches(dir)).toBeUndefined();
    await rm(join(dir, "reftable"), { recursive: true });
    await writeFile(join(dir, "refs", "heads", "broken"), "ref: refs/heads/main\n");
    expect(await readHead(dir, "broken")).toBeUndefined();
    expect(await readBranches(dir)).toBeUndefined();
    await rm(join(dir, "refs", "heads", "broken"));
    expect(await readHead(dir, "main")).toBeTypeOf("string");
  });
});

describe("the reads of a repository that something else moves", () => {
  it("sees a commit, a branch made, a branch deleted and a remote changed from outside at once", async () => {
    const repository = new Repository(dir, counting);
    const first = await outsideCommit({ "a.txt": "one", "src/b.txt": "two" });
    await git(["update-ref", "refs/heads/main", first]);
    expect((await repository.tree("main", "")).map((entry) => entry.name)).toEqual([
      "src",
      "a.txt",
    ]);
    expect((await repository.files("main", 100)).paths).toEqual(["a.txt", "src/b.txt"]);

    // A push from outside: the branch moves to a commit with other files.
    const second = await outsideCommit({ "c.txt": "three", "src/d.txt": "four" }, first);
    await git(["update-ref", "refs/heads/main", second]);
    expect((await repository.tree("main", "")).map((entry) => entry.name)).toEqual([
      "src",
      "c.txt",
    ]);
    expect((await repository.tree("main", "src")).map((entry) => entry.name)).toEqual(["d.txt"]);
    expect((await repository.files("main", 100)).paths).toEqual(["c.txt", "src/d.txt"]);
    expect(await repository.head("main")).toBe(second);

    // The branch back on the first commit (a history rewritten at the remote): its first state.
    await git(["update-ref", "refs/heads/main", first]);
    expect((await repository.files("main", 100)).paths).toEqual(["a.txt", "src/b.txt"]);
    await git(["update-ref", "refs/heads/main", second]);

    // Another branch made, then deleted, from outside.
    await git(["update-ref", "refs/heads/other", first]);
    expect((await repository.branches()).map((branch) => branch.name)).toEqual(["main", "other"]);
    await git(["update-ref", "-d", "refs/heads/other"]);
    expect((await repository.branches()).map((branch) => branch.name)).toEqual(["main"]);
    await expect(repository.tree("other", "")).rejects.toBeInstanceOf(NotFound);

    // The remote, changed from outside by git itself, twice with the same length.
    expect(await repository.remoteUrl()).toBeNull();
    await git(["remote", "add", "origin", "https://example.com/a.git"]);
    expect(await repository.remoteUrl()).toBe("https://example.com/a.git");
    await git(["remote", "set-url", "origin", "https://example.com/b.git"]);
    expect(await repository.remoteUrl()).toBe("https://example.com/b.git");
    await git(["remote", "remove", "origin"]);
    expect(await repository.remoteUrl()).toBeNull();
  });

  it("asks git for nothing it already knows, and answers as before when it is asked", async () => {
    const repository = new Repository(dir, counting);
    await git([
      "update-ref",
      "refs/heads/main",
      await outsideCommit({ "c.txt": "three", "src/d.txt": "four" }),
    ]);
    await repository.tree("main", "src");
    await repository.files("main", 100);
    await repository.remoteUrl();
    processes = 0;
    for (let read = 0; read < 5; read++) {
      await repository.tree("main", "src");
      await repository.files("main", 100);
      await repository.branches();
      await repository.defaultBranch();
      await repository.head("main");
      await repository.remoteUrl();
    }
    expect(processes).toBe(0);
    // What is kept is not shared with the caller: changing an answer changes no later one.
    const entries = await repository.tree("main", "src");
    entries.pop();
    expect(await repository.tree("main", "src")).toHaveLength(1);
    expect(entries).toHaveLength(0);
    expect((await repository.files("main", 1)).truncated).toBe(true);
    expect((await repository.files("main", 100)).truncated).toBe(false);
  });
});
