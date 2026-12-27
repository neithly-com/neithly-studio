import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Command } from "#src/dev-process";
import { messageOf } from "#src/dev-process";
import { existsOn, registryStep, type Registry, Stop } from "#src/publish-registry";

/**
 * `neithly-studio extension publish` (ADR 0108): checks, tags, makes the release and opens the pull
 * request that lists the extension in the registry. It reads first and writes nothing until the
 * author said yes. It uses the `git` and `gh` the author is already signed in with, and holds no token.
 */

export interface PublishInput {
  folder: string;
  /** Skips the question. */
  yes: boolean;
  /** Shows the plan and stops. */
  dryRun: boolean;
  /** Runs `git` and `gh`, in the folder of the extension. */
  command: Command;
  /** The three levels of `extension check`: its exit code. */
  check: () => Promise<number>;
  ask: (question: string) => Promise<boolean>;
  out: (text: string) => void;
  err: (text: string) => void;
}

/** What a publication needs to know, read before anything is written. */
export interface Facts {
  id: string;
  version: string;
  tag: string;
  repository: string;
  /** The folder of the extension in the repository: "" at its root. */
  path: string;
  head: string;
  /** The tag is already on the remote, at this commit. */
  tagAt: string | undefined;
  /** The tag exists in this clone, on the commit to publish. */
  localTag: boolean;
  /** The GitHub release of the tag is made. */
  released: boolean;
  registry: Registry;
}

const GITHUB = /github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;
const REGISTRY = "neithly-com/neithly-studio-registry";

async function manifestOf(folder: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(join(folder, "extension.json"), "utf8"));
  } catch (error) {
    throw new Stop(`${folder}/extension.json cannot be read: ${messageOf(error)}`);
  }
  const id =
    typeof parsed === "object" && parsed !== null && "id" in parsed ? parsed.id : undefined;
  const version =
    typeof parsed === "object" && parsed !== null && "version" in parsed
      ? parsed.version
      : undefined;
  if (typeof id !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(id)) {
    throw new Stop("extension.json has no id of the form <owner>/<name>");
  }
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Stop("extension.json has no version of the form 1.2.3");
  }
  return { id, version };
}

/** Reads the repository and the registry, and refuses what must not be published. */
export async function readFacts(input: PublishInput): Promise<Facts> {
  const run = async (program: string, args: string[]) => {
    const done = await input.command(program, args, input.folder, { quiet: true });
    return { ...done, output: done.output.trim() };
  };
  const needs = async (program: string, args: string[], problem: string) => {
    const done = await run(program, args);
    if (!done.ok) throw new Stop(`${problem}${done.output ? `: ${done.output}` : ""}`);
    return done.output;
  };
  const { id, version } = await manifestOf(input.folder);
  const tag = `v${version}`;
  const remote = await needs(
    "git",
    ["remote", "get-url", "origin"],
    "This folder has no git remote `origin`",
  );
  const match = GITHUB.exec(remote);
  if (!match) throw new Stop(`The remote ${remote} is not a GitHub repository`);
  const repository = `${match[1]}/${match[2]}`;
  if ((await needs("git", ["status", "--porcelain"], "git status failed")) !== "") {
    throw new Stop("Some files are not committed: commit them, then publish again");
  }
  const head = await needs("git", ["rev-parse", "HEAD"], "git rev-parse failed");
  const pushed = await needs("git", ["branch", "-r", "--contains", head], "git branch failed");
  if (pushed === "") throw new Stop("The last commit is not pushed: push it, then publish again");
  const path = (await needs("git", ["rev-parse", "--show-prefix"], "git rev-parse failed")).replace(
    /\/$/,
    "",
  );
  const listed = await needs(
    "git",
    ["ls-remote", "origin", `refs/tags/${tag}`],
    "git ls-remote failed",
  );
  const tagAt = listed.split("\n")[0]?.split("\t")[0] || undefined;
  if (tagAt !== undefined && tagAt !== head) {
    throw new Stop(
      `The tag ${tag} is already on another commit: raise the version in extension.json`,
    );
  }
  const released = await existsOn(
    input,
    "gh",
    ["release", "view", tag, "--repo", repository],
    "Reading the release",
  );
  const login = await run("gh", ["api", "user", "--jq", ".login"]);
  if (!login.ok) throw new Stop("`gh` is not signed in: run `gh auth login`, then publish again");
  const listedEntry = await existsOn(
    input,
    "gh",
    ["api", `repos/${REGISTRY}/contents/registry/${id.toLowerCase()}.json`],
    "Reading the registry",
  );
  // A release is the end of the first steps, not of the publication: the entry may still be missing.
  if (released && listedEntry)
    throw new Stop(`${id} ${version} is already published: raise the version`);
  if (released && tagAt === undefined) {
    throw new Stop(`The release ${tag} exists without its tag: remove it, then publish again`);
  }
  const local = await run("git", ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]);
  if (local.ok && local.output !== head) {
    throw new Stop(`A local tag ${tag} is on another commit: delete it or raise the version`);
  }
  return {
    id,
    version,
    tag,
    repository,
    path,
    head,
    tagAt,
    localTag: local.ok,
    released,
    registry: { repo: REGISTRY, listed: listedEntry, login: login.output },
  };
}

/** What will be done, one line each. */
export function planOf(facts: Facts): string[] {
  const lines = [
    facts.tagAt
      ? `The tag ${facts.tag} is already pushed: kept.`
      : `Create and push the tag ${facts.tag}.`,
    facts.released
      ? `The GitHub release ${facts.tag} is already made: kept.`
      : `Make the GitHub release ${facts.tag} of ${facts.repository}.`,
  ];
  lines.push(
    facts.registry.listed
      ? `${facts.id} is already in the registry: nothing to send, the index reads the new tag within the hour.`
      : `Open a pull request to ${facts.registry.repo} that lists ${facts.id} (from a fork of yours).`,
  );
  return lines;
}

/** The whole command: check, read, plan, ask, do. */
export async function publishExtension(input: PublishInput): Promise<number> {
  try {
    const checked = await input.check();
    if (checked !== 0) {
      input.err("Nothing was published: the check fails. Fix it, then publish again.\n");
      return 1;
    }
    const facts = await readFacts(input);
    input.out(
      `Publishing ${facts.id} ${facts.version}:\n${planOf(facts)
        .map((line) => `  - ${line}`)
        .join("\n")}\n`,
    );
    if (input.dryRun) {
      input.out("Dry run: nothing was written.\n");
      return 0;
    }
    if (!input.yes && !(await input.ask("Continue? [y/N] "))) {
      input.out("Stopped: nothing was written.\n");
      return 0;
    }
    return await act(input, facts);
  } catch (error) {
    if (error instanceof Stop) {
      input.err(`Nothing was published: ${error.message}\n`);
      return 1;
    }
    throw error;
  }
}

async function act(input: PublishInput, facts: Facts): Promise<number> {
  const step = async (what: string, program: string, args: string[]) => {
    const done = await input.command(program, args, input.folder, { quiet: true });
    if (!done.ok) {
      const tail = done.output.trim().split("\n").slice(-3).join(" | ");
      throw new Stop(`${what} failed (${tail}). Run the command again: it goes on from here.`);
    }
    input.out(`✓ ${what}\n`);
  };
  try {
    if (!facts.tagAt) {
      if (!facts.localTag) await step(`Tag ${facts.tag}`, "git", ["tag", facts.tag, facts.head]);
      await step(`Push ${facts.tag}`, "git", ["push", "origin", facts.tag]);
    }
    if (!facts.released) {
      await step(`Release ${facts.tag}`, "gh", [
        "release",
        "create",
        facts.tag,
        "--repo",
        facts.repository,
        "--title",
        facts.tag,
        "--generate-notes",
        "--verify-tag",
      ]);
    }
    if (!facts.registry.listed) await registryStep(input, facts, step);
  } catch (error) {
    if (error instanceof Stop) {
      input.err(`${error.message}\n`);
      return 1;
    }
    throw error;
  }
  input.out(`Published ${facts.id} ${facts.version}.\n`);
  return 0;
}
