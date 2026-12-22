/**
 * Promotes `dev` to `staging` (`docs/dev/releases.md`, ADR 0064): waits for the CI of `dev` on the
 * commit, stops if it is not green, fast-forwards `staging` to it, and leaves the checklist as a
 * comment on the commit.
 *
 * Usage: pnpm promote [commit] [--dry-run]
 *   commit     the commit of `dev` to promote, its last one by default
 *   --dry-run  waits and prints the checklist, and pushes nothing
 *
 * GitHub is read through `gh api`, which is signed in wherever a promotion is made.
 */
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

const REPOSITORY = "neithly-com/nocode-platform";
const MIGRATIONS = "packages/db/migrations";
const REVISION_FILE = "packages/generator/base/packages/workflow/src/admin.ts";

// The CI of dev takes about 20 minutes, more when the runners are busy.
const WAIT_MINUTES = 90;
const POLL_SECONDS = 60;
// The run is created a few seconds after the push to dev.
const RUN_APPEARS_MINUTES = 5;

export type Run = { id: number; status: string; conclusion: string | null; html_url: string };
export type Job = { name: string; conclusion: string | null };
export type Migration = { name: string; sql: string };

/** What a run of the CI allows: to promote, to wait for its end, or neither. */
export function verdict(run: Run | undefined): "green" | "wait" | "red" {
  if (!run || run.status !== "completed") return "wait";
  return run.conclusion === "success" ? "green" : "red";
}

/** The statements of a migration that can change or lose rows, or fail on those already there. */
export function riskyStatements(sql: string) {
  return sql
    .replaceAll(/--.*$/gm, "")
    .split(";")
    .map((statement) => statement.replaceAll(/\s+/g, " ").trim())
    .filter((statement) => {
      // A foreign key says what a deletion does later: it touches no row now.
      const text = statement.replaceAll(/\bon (?:delete|update)\b/gi, "");
      if (/^create table\b/i.test(text)) return false;
      return (
        /\b(?:drop|truncate|update|delete|rename|set data type|set not null)\b/i.test(text) ||
        /^insert\b/i.test(text) ||
        (/\badd column\b/i.test(text) && /\bnot null\b/i.test(text) && !/\bdefault\b/i.test(text))
      );
    });
}

export type Checklist = {
  from: string;
  to: string;
  run: Run;
  jobs: Job[];
  pullRequests: string[];
  migrations: Migration[];
  /** `ADMIN_REVISION` before and after. */
  revision: { before: string; after: string };
  generatorChanged: boolean;
};

/** The checklist of `docs/dev/releases.md`, in Markdown, as it is kept on the commit. */
export function checklistText(checklist: Checklist) {
  const { from, to, run, jobs, pullRequests, migrations, revision, generatorChanged } = checklist;
  const named = (conclusion: string) =>
    jobs
      .filter((job) => job.conclusion === conclusion)
      .map((job) => job.name)
      .join(", ") || "none";
  const lines = [
    "## Promotion to `staging`",
    "",
    `\`${from.slice(0, 8)}\` → \`${to.slice(0, 8)}\`, ${pullRequests.length} pull request(s).`,
    "",
    `1. **CI of \`dev\`**: green, [run ${run.id}](${run.html_url}).`,
    `   Passed: ${named("success")}. Skipped: ${named("skipped")}.`,
    "2. **End-to-end tests**: run by the CI of each pull request, not again on `dev`.",
    `   Generator changed: ${generatorChanged ? "yes" : "no"}.`,
  ];
  if (migrations.length === 0) {
    lines.push("3. **Migrations**: none.");
  } else {
    lines.push(`3. **Migrations**: ${migrations.length}.`);
    for (const { name, sql } of migrations) {
      const risky = riskyStatements(sql);
      lines.push(`   - \`${name}\`: ${risky.length ? "touches existing rows" : "only adds"}`);
      for (const statement of risky) {
        lines.push(`     - \`${statement.replaceAll("`", "'").slice(0, 200)}\``);
      }
    }
  }
  lines.push(
    revision.before === revision.after
      ? `4. **Existing projects**: \`ADMIN_REVISION\` stays ${revision.after}.`
      : `4. **Existing projects**: \`ADMIN_REVISION\` goes from ${revision.before} to ${revision.after}, their code of the tool is to update.`,
    "",
    "<details><summary>What it brings</summary>",
    "",
    ...pullRequests.map((title) => `- ${title}`),
    "",
    "</details>",
  );
  return lines.join("\n");
}

function git(...args: string[]) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
}

function github(path: string, body?: unknown): unknown {
  const args = ["api", `repos/${REPOSITORY}/${path}`];
  if (body) args.push("--method", "POST", "--input", "-");
  const output = execFileSync("gh", args, {
    encoding: "utf8",
    input: body ? JSON.stringify(body) : undefined,
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(output);
}

/** The run that the push of a commit to dev started: those of a queue or a pull request differ. */
function runOfDev(sha: string) {
  const found = github(`actions/workflows/ci.yml/runs?branch=dev&event=push&head_sha=${sha}`) as {
    workflow_runs: Run[];
  };
  return found.workflow_runs[0];
}

/** Waits here, in one command, so that no agent has to come back and look. */
async function finishedRun(sha: string) {
  const start = Date.now();
  const minutes = () => (Date.now() - start) / 60_000;
  let announced = false;
  for (;;) {
    const run = runOfDev(sha);
    if (run && verdict(run) !== "wait") return run;
    if (!run && minutes() > RUN_APPEARS_MINUTES) {
      // The merge queue pushes several merges at once: only the last one gets a run.
      throw new Error(`The CI never ran on ${sha} in dev: promote a later commit.`);
    }
    if (minutes() > WAIT_MINUTES) {
      throw new Error(`The CI has not finished after ${WAIT_MINUTES} minutes: ${run?.html_url}`);
    }
    if (run && !announced) {
      console.log(`Waiting for the CI of dev: ${run.html_url}`);
      announced = true;
    }
    await sleep(POLL_SECONDS * 1000);
  }
}

function fileAt(sha: string, path: string) {
  try {
    return git("show", `${sha}:${path}`);
  } catch {
    return "";
  }
}

function readChecklist(from: string, to: string, run: Run): Checklist {
  const revision = (sha: string) =>
    /ADMIN_REVISION = (\d+)/.exec(fileAt(sha, REVISION_FILE))?.[1] ?? "unknown";
  const { jobs } = github(`actions/runs/${run.id}/jobs?per_page=100`) as { jobs: Job[] };
  const changed = git("diff", "--name-only", "--no-renames", from, to).split("\n");
  return {
    from,
    to,
    run,
    jobs,
    pullRequests: git("log", "--first-parent", "--format=%s%x09%b%x00", `${from}..${to}`)
      .split("\0")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        // A merge of the queue: "Merge pull request #12 from …", then the title.
        const [subject = "", body = ""] = entry.split("\t");
        const number = /^Merge pull request (#\d+)/.exec(subject)?.[1];
        const title = body.split("\n")[0]?.trim();
        return number && title ? `${title} (${number})` : subject;
      }),
    migrations: changed
      .filter((file) => file.startsWith(`${MIGRATIONS}/`) && file.endsWith(".sql"))
      .map((file) => ({
        name: file.slice(MIGRATIONS.length + 1).replace(/\/migration\.sql$/, ""),
        sql: fileAt(to, file),
      })),
    revision: { before: revision(from), after: revision(to) },
    generatorChanged: changed.some((file) => file.startsWith("packages/generator/")),
  };
}

const isAncestor = (ancestor: string, commit: string) => {
  try {
    git("merge-base", "--is-ancestor", ancestor, commit);
    return true;
  } catch {
    return false;
  }
};

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "dry-run": { type: "boolean", default: false } },
  });
  git(
    "fetch",
    "origin",
    "+refs/heads/dev:refs/remotes/origin/dev",
    "+refs/heads/staging:refs/remotes/origin/staging",
  );
  const to = git("rev-parse", "--verify", `${positionals[0] ?? "origin/dev"}^{commit}`);
  const from = git("rev-parse", "origin/staging");
  if (isAncestor(to, from)) {
    console.log(`staging already has ${to.slice(0, 8)}: nothing to promote.`);
    return;
  }
  if (!isAncestor(to, "origin/dev")) throw new Error(`${to} is not in dev.`);
  if (!isAncestor(from, to))
    throw new Error("staging has commits that dev lacks: stop and report.");

  const run = await finishedRun(to);
  if (verdict(run) === "red") {
    throw new Error(
      `The CI of dev is ${run.conclusion} on ${to}, nothing promoted: ${run.html_url}`,
    );
  }
  const text = checklistText(readChecklist(from, to, run));
  console.log(text);
  if (values["dry-run"]) return;

  // Without force: refused if staging moved meanwhile.
  git("push", "origin", `${to}:refs/heads/staging`);
  const comment = github(`commits/${to}/comments`, { body: text }) as { html_url: string };
  console.log(`\nstaging is at ${to.slice(0, 8)}. Checklist: ${comment.html_url}`);
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
