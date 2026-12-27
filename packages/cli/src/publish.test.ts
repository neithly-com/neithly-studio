import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Command } from "#src/dev-process";
import { type PublishInput, publishExtension } from "#src/publish";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "publish-"));
  await mkdir(folder, { recursive: true });
  await writeFile(
    join(folder, "extension.json"),
    JSON.stringify({ id: "Ada/Counter", version: "1.2.0" }),
  );
});
afterEach(() => rm(folder, { recursive: true, force: true }));

interface World {
  dirty?: boolean;
  pushed?: boolean;
  remote?: string;
  tagAt?: string;
  released?: boolean;
  listed?: boolean;
  signedIn?: boolean;
  failing?: string;
  localTag?: string;
  forkBranch?: boolean;
  entryOnBranch?: boolean;
  prOpen?: boolean;
  networkDown?: boolean;
}

/** A fake git and gh: they answer from `world` and note every call. */
function fakes(world: World = {}) {
  const calls: string[] = [];
  const command: Command = async (program, args) => {
    const line = `${program} ${args.join(" ")}`;
    calls.push(line);
    const yes = (output = "") => ({ ok: true, output });
    const no = (output = "") => ({ ok: false, output });
    if (world.failing && line.startsWith(world.failing)) return no("boom");
    if (line.startsWith("git remote")) return yes(world.remote ?? "git@github.com:ada/counter.git");
    if (line.startsWith("git status")) return yes(world.dirty ? " M src/a.ts" : "");
    if (world.networkDown && line.startsWith("gh release view")) return no("connection refused");
    if (line.startsWith("git rev-parse HEAD")) return yes("abc123");
    if (line.startsWith("git rev-parse -q --verify"))
      return world.localTag ? yes(world.localTag) : no();
    if (line.startsWith("git branch")) return yes(world.pushed === false ? "" : "origin/main");
    if (line.startsWith("git rev-parse --show-prefix")) return yes("modules/counter/");
    if (line.startsWith("git ls-remote"))
      return yes(world.tagAt ? `${world.tagAt}\trefs/tags/v1.2.0` : "");
    if (line.startsWith("gh release view")) return world.released ? yes() : no("not found");
    if (line === "gh api user --jq .login")
      return world.signedIn === false ? no("not logged in") : yes("ada");
    if (
      line.includes("/contents/registry/ada/counter.json") &&
      !line.includes("-X PUT") &&
      !line.includes("?ref=")
    ) {
      return world.listed ? yes("{}") : no("404");
    }
    if (line.includes("/forks")) return yes("ada/neithly-studio-registry");
    if (line.endsWith("--jq .default_branch")) return yes("main");
    if (line.includes("git/ref/heads/main")) return yes("sha-main");
    if (line.includes("git/ref/heads/list-")) return world.forkBranch ? yes("{}") : no("HTTP 404");
    if (line.includes("contents/registry/ada/counter.json?ref="))
      return world.entryOnBranch ? yes("{}") : no("HTTP 404");
    if (line.endsWith("--jq .id")) return yes("42");
    if (line.includes("pulls?state=open")) return yes(world.prOpen ? "1" : "0");
    return yes();
  };
  return { calls, command };
}

function input(world: World = {}, over: Partial<PublishInput> = {}) {
  const { calls, command } = fakes(world);
  const out: string[] = [];
  const err: string[] = [];
  const asked: string[] = [];
  const base: PublishInput = {
    folder,
    yes: false,
    dryRun: false,
    command,
    check: async () => 0,
    ask: async (question) => (asked.push(question), true),
    out: (text) => out.push(text),
    err: (text) => err.push(text),
  };
  return { calls, out, err, asked, run: () => publishExtension({ ...base, ...over }) };
}

const writes = (calls: string[]) =>
  calls.filter((line) => /^git (tag|push)|^gh release create|-X (POST|PUT)/.test(line));

describe("extension publish", () => {
  it("writes nothing when the check fails", async () => {
    const run = input({}, { check: async () => 1 });
    expect(await run.run()).toBe(1);
    expect(run.calls).toEqual([]);
    expect(run.err.join("")).toContain("Nothing was published: the check fails");
  });

  it("shows what it will do and asks first, then tags, releases and opens the pull request", async () => {
    const run = input();
    expect(await run.run()).toBe(0);
    expect(run.out.join("")).toContain("Create and push the tag v1.2.0");
    expect(run.asked).toEqual(["Continue? [y/N] "]);
    const done = writes(run.calls);
    expect(done[0]).toBe("git tag v1.2.0 abc123");
    expect(done[1]).toBe("git push origin v1.2.0");
    expect(done[2]).toContain("gh release create v1.2.0 --repo ada/counter");
    expect(
      run.calls.some(
        (line) => line.includes("contents/registry/ada/counter.json") && line.includes("-X PUT"),
      ),
    ).toBe(true);
    const entry = run.calls.find((line) => line.includes("-X PUT")) ?? "";
    const content = /content=(\S+)/.exec(entry)?.[1] ?? "";
    expect(JSON.parse(Buffer.from(content, "base64").toString())).toEqual({
      repository: "ada/counter",
      repositoryId: 42,
      path: "modules/counter",
    });
    expect(
      run.calls.some((line) => line.includes("repos/neithly-com/neithly-studio-registry/pulls ")),
    ).toBe(true);
  });

  it("writes nothing when the answer is no, or with --dry-run", async () => {
    const no = input({}, { ask: async () => false });
    expect(await no.run()).toBe(0);
    expect(writes(no.calls)).toEqual([]);
    const dry = input({}, { dryRun: true });
    expect(await dry.run()).toBe(0);
    expect(dry.asked).toEqual([]);
    expect(writes(dry.calls)).toEqual([]);
  });

  it("does not ask with --yes", async () => {
    const run = input({}, { yes: true });
    expect(await run.run()).toBe(0);
    expect(run.asked).toEqual([]);
  });

  it.each([
    ["files not committed", { dirty: true }, "not committed"],
    ["a commit not pushed", { pushed: false }, "not pushed"],
    [
      "a version already released and listed",
      { released: true, tagAt: "abc123", listed: true },
      "already published",
    ],
    ["a local tag on another commit", { localTag: "other" }, "local tag"],
    ["a release without its tag", { released: true }, "without its tag"],
    ["a network failure reading the release", { networkDown: true }, "Reading the release failed"],
    ["a tag on another commit", { tagAt: "other" }, "already on another commit"],
    ["gh not signed in", { signedIn: false }, "not signed in"],
    [
      "a remote that is not GitHub",
      { remote: "https://example.com/a/b.git" },
      "not a GitHub repository",
    ],
  ] as const)("stops before the question: %s", async (_name, world, said) => {
    const run = input(world);
    expect(await run.run()).toBe(1);
    expect(run.err.join("")).toContain(said);
    expect(run.asked).toEqual([]);
    expect(writes(run.calls)).toEqual([]);
  });

  it("goes on after a stop: the tag already pushed is kept, an entry already listed is not sent again", async () => {
    const run = input({ tagAt: "abc123", listed: true }, { yes: true });
    expect(await run.run()).toBe(0);
    const done = writes(run.calls);
    expect(done).toHaveLength(1);
    expect(done[0]).toContain("gh release create");
  });

  it("goes on to the registry when the release was made by an earlier run", async () => {
    const run = input({ released: true, tagAt: "abc123" }, { yes: true });
    expect(await run.run()).toBe(0);
    expect(run.out.join("")).toContain("already made");
    expect(run.calls.some((line) => line.startsWith("gh release create"))).toBe(false);
    expect(
      run.calls.some((line) => line.includes("repos/neithly-com/neithly-studio-registry/pulls ")),
    ).toBe(true);
  });

  it.each([
    ["the branch of the fork", { forkBranch: true }, "git/refs"],
    ["the entry on the branch", { entryOnBranch: true }, "-X PUT"],
    ["the pull request", { prOpen: true }, "neithly-studio-registry/pulls "],
  ] as const)("does not make again %s", async (_name, world, call) => {
    const run = input({ released: true, tagAt: "abc123", ...world }, { yes: true });
    expect(await run.run()).toBe(0);
    expect(run.calls.filter((line) => line.includes(call) && line.includes("-X"))).toEqual([]);
  });

  it("keeps a local tag already on the commit instead of making it again", async () => {
    const run = input({ localTag: "abc123" }, { yes: true });
    expect(await run.run()).toBe(0);
    expect(run.calls.some((line) => line.startsWith("git tag"))).toBe(false);
    expect(run.calls).toContain("git push origin v1.2.0");
  });

  it("says where to go on when a step fails", async () => {
    const run = input({ failing: "gh release create" }, { yes: true });
    expect(await run.run()).toBe(1);
    expect(run.err.join("")).toContain("Release v1.2.0 failed");
    expect(run.err.join("")).toContain("Run the command again");
    expect(run.calls.some((line) => line.includes("/forks"))).toBe(false);
  });
});
