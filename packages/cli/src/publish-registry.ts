import type { Facts, PublishInput } from "#src/publish";

/** Why nothing (more) is published: said as is, exit code 1. */
export class Stop extends Error {}

export interface Registry {
  /** `<owner>/<repository>` of the registry. */
  repo: string;
  /** The extension already has its entry there. */
  listed: boolean;
  /** The account `gh` is signed in with. */
  login: string;
}

type Step = (what: string, program: string, args: string[]) => Promise<void>;

/**
 * The first publication of an extension: a fork of the registry, a branch with `registry/<owner>/<name>.json`,
 * a pull request. Each piece is skipped when an earlier run already did it, so that a run that stopped goes on.
 */
export async function registryStep(input: PublishInput, facts: Facts, step: Step) {
  const { repo, login } = facts.registry;
  const probe = async (args: string[]) =>
    (await input.command("gh", args, input.folder, { quiet: true })).ok;
  const read = async (args: string[], problem: string) => {
    const done = await input.command("gh", args, input.folder, { quiet: true });
    if (!done.ok)
      throw new Stop(
        `${problem} (${done.output.trim().split("\n").slice(-2).join(" | ")}). Run the command again.`,
      );
    return done.output.trim();
  };
  const file = `registry/${facts.id.toLowerCase()}.json`;
  const branch = `list-${facts.id.toLowerCase().replace("/", "-")}`;
  const fork = await read(
    ["api", "-X", "POST", `repos/${repo}/forks`, "--jq", ".full_name"],
    "Forking the registry failed",
  );
  const base = await read(
    ["api", `repos/${repo}`, "--jq", ".default_branch"],
    "Reading the registry failed",
  );
  if (!(await probe(["api", `repos/${fork}/git/ref/heads/${branch}`]))) {
    const sha = await read(
      ["api", `repos/${repo}/git/ref/heads/${base}`, "--jq", ".object.sha"],
      "Reading the registry failed",
    );
    await step("Branch of your fork", "gh", [
      "api",
      "-X",
      "POST",
      `repos/${fork}/git/refs`,
      "-f",
      `ref=refs/heads/${branch}`,
      "-f",
      `sha=${sha}`,
    ]);
  }
  if (!(await probe(["api", `repos/${fork}/contents/${file}?ref=${branch}`]))) {
    const id = await read(
      ["api", `repos/${facts.repository}`, "--jq", ".id"],
      "Reading your repository failed",
    );
    const entry = `${JSON.stringify({ repository: facts.repository, repositoryId: Number(id), path: facts.path }, null, 2)}\n`;
    await step(`Entry ${file}`, "gh", [
      "api",
      "-X",
      "PUT",
      `repos/${fork}/contents/${file}`,
      "-f",
      `message=feat: list ${facts.id}`,
      "-f",
      `content=${Buffer.from(entry).toString("base64")}`,
      "-f",
      `branch=${branch}`,
    ]);
  }
  const open = await read(
    ["api", `repos/${repo}/pulls?state=open&head=${login}:${branch}`, "--jq", "length"],
    "Reading the pull requests failed",
  );
  if (open === "0") {
    await step("Pull request to the registry", "gh", [
      "api",
      "-X",
      "POST",
      `repos/${repo}/pulls`,
      "-f",
      `title=List ${facts.id}`,
      "-f",
      `head=${login}:${branch}`,
      "-f",
      `base=${base}`,
      "-f",
      `body=Lists ${facts.id} ${facts.version} (${facts.repository}), opened by \`neithly-studio extension publish\`.`,
    ]);
  }
}
