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

/**
 * Whether something exists on GitHub: a "not found" says no, any other failure (the network, a
 * refused token) stops the command, so that it is never read as "does not exist" and made again.
 */
export async function existsOn(
  input: PublishInput,
  program: string,
  args: string[],
  what: string,
): Promise<boolean> {
  const done = await input.command(program, args, input.folder, { quiet: true });
  if (done.ok) return true;
  if (/not found|\b404\b/i.test(done.output)) return false;
  throw new Stop(
    `${what} failed (${done.output.trim().split("\n").slice(-2).join(" | ")}). Publish again.`,
  );
}

type Step = (what: string, program: string, args: string[]) => Promise<void>;

/**
 * The first publication of an extension: a fork of the registry, a branch with `registry/<owner>/<name>.json`,
 * a pull request. Each piece is skipped when an earlier run already did it, so that a run that stopped goes on.
 */
export async function registryStep(input: PublishInput, facts: Facts, step: Step) {
  const { repo, login } = facts.registry;
  const probe = (args: string[], what: string) => existsOn(input, "gh", args, what);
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
  if (!(await probe(["api", `repos/${fork}/git/ref/heads/${branch}`], "Reading your fork"))) {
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
  if (
    !(await probe(["api", `repos/${fork}/contents/${file}?ref=${branch}`], "Reading your fork"))
  ) {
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
