/**
 * Promotes `dev` to `staging` (`docs/dev/releases.md`, ADR 0064): waits for the CI of `dev` on the
 * commit, stops if it is not green, fast-forwards `staging` to it, and leaves the checklist as a
 * comment on the commit.
 *
 * The CI of `dev` runs it by itself at the end of a green run (`promote` in `ci.yml`), so nobody has
 * to think of it. By hand, it makes up for a promotion that failed there.
 *
 * Usage: pnpm promote [commit] [--dry-run] [--check-project-passed] [--run <id>]
 *   commit                  the commit of `dev` to promote, its last one by default
 *   --dry-run               waits and prints the checklist, and pushes nothing
 *   --check-project-passed  says that `check-project` passed on this commit, run by hand: asked
 *                           when the generator changed and the CI of `dev` did not run it
 *   --run <id>              for the CI only: the run that calls the command, which cannot wait for
 *                           its own end. Its `gate` must have passed
 *
 * GitHub is read through `gh api`, which is signed in wherever a promotion is made.
 */
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

// A workflow says which repository it runs in, whatever its name; `pnpm promote` by hand does not.
const REPOSITORY = process.env.GITHUB_REPOSITORY ?? "neithly-com/nocode-platform";
const MIGRATIONS = "packages/db/migrations";
const REVISION_FILE = "packages/generator/base/packages/workflow/src/admin.ts";

// What a push to staging starts, but not a push made with the token of a workflow: GitHub starts
// nothing for it, except what is asked for by name. The CI is there for the pull request of the
// release: it alone runs the e2e, the bootstrap and the image on the code brought together.
export const STAGING_WORKFLOWS = ["ci.yml", "image.yml", "desktop.yml", "project-status.yml"];
/** The job of `ci.yml` that promotes. */
const PROMOTE_JOB = "promote";

// The CI of dev takes about 20 minutes, more when the runners are busy.
const WAIT_MINUTES = 90;
const POLL_SECONDS = 60;
// The run is created a few seconds after the push to dev.
const RUN_APPEARS_MINUTES = 5;
// GitHub answers with an error now and then: only a series of them ends the wait.
const FAILED_READS = 5;

export type Run = { id: number; status: string; conclusion: string | null; html_url: string };
export type Job = { name: string; conclusion: string | null };
export type Migration = { name: string; sql: string };

/** What a run of the CI allows: to promote, to wait for its end, or neither. */
export function verdict(run: Run | undefined): "green" | "wait" | "red" {
  if (!run || run.status !== "completed") return "wait";
  return run.conclusion === "success" ? "green" : "red";
}

/** Whether every job the merge depends on passed, whatever became of the promotion itself. */
export function gatePassed(jobs: readonly Job[]) {
  return jobs.some((job) => job.name === "gate" && job.conclusion === "success");
}

const ADDITIVE = [
  /^create (?:table|schema|type|sequence|index)\b/i,
  /^alter table \S+ alter column \S+ (?:drop not null|(?:set|drop) default)\b/i,
];

/** Whether an `alter table` does more than one thing: a comma outside parentheses and quotes. */
function hasSeveralActions(statement: string) {
  if (!/^alter table\b/i.test(statement)) return false;
  let bare = statement.replaceAll(/'(?:[^']|'')*'|"[^"]*"/g, "");
  // From the innermost pair out: `numeric(10, 2)` in a `check (…)`.
  for (let before = ""; before !== bare;) {
    before = bare;
    bare = bare.replaceAll(/\([^()]*\)/g, "");
  }
  return bare.includes(",");
}

/** The foreign keys that rows already there cannot refuse: of a new table, or on new columns. */
function newForeignKeys(statements: readonly string[]) {
  const created = new Set<string>();
  const added = new Set<string>();
  for (const statement of statements) {
    const table = /^create table (?:if not exists )?(\S+)/i.exec(statement)?.[1];
    if (table) created.add(table);
    const column = /^alter table (\S+) add column (?:if not exists )?("[^"]+"|\S+)/i.exec(
      statement,
    );
    // With a default, the rows there get a value, which the key can refuse.
    if (column && !/\bdefault\b/i.test(statement)) added.add(`${column[1]} ${column[2]}`);
  }
  return new Set(
    statements.filter((statement) => {
      const key = /^alter table (\S+) add constraint \S+ foreign key ?\(([^)]*)\)/i.exec(statement);
      if (!key) return false;
      const [, table = "", columns = ""] = key;
      return (
        created.has(table) ||
        columns.split(",").every((column) => added.has(`${table} ${column.trim()}`))
      );
    }),
  );
}

/**
 * The statements of a migration to read before promoting: all but those known to only add. A
 * new kind of statement is so shown rather than missed, unlike `risksOf` (migrations.test.ts of
 * `packages/db`), which names the ones that need a reason in their pull request.
 */
export function statementsToRead(sql: string) {
  const statements = sql
    .replaceAll(/--.*$/gm, "")
    .split(";")
    .map((statement) => statement.replaceAll(/\s+/g, " ").trim())
    .filter(Boolean);
  const keys = newForeignKeys(statements);
  return statements.filter((statement) => {
    if (hasSeveralActions(statement)) return true;
    if (keys.has(statement) || ADDITIVE.some((pattern) => pattern.test(statement))) return false;
    const addsColumn = /^alter table \S+ add column\b/i.test(statement);
    const needsValue = /\bnot null\b/i.test(statement) && !/\bdefault\b/i.test(statement);
    return !addsColumn || needsValue || /\b(?:unique|check)\b/i.test(statement);
  });
}

/** The title of a pull request from its merge commit (subject, then body), as the queue writes it. */
export function titleOfMerge(subject: string, body: string) {
  const number = /^Merge pull request (#\d+)/.exec(subject)?.[1];
  const title = body.split("\n")[0]?.trim();
  return number && title ? `${title} (${number})` : subject;
}

/** Whether `check-project`, asked when the generator changed, passed, and how it is known. */
export function checkProject(generatorChanged: boolean, jobs: readonly Job[], byHand: boolean) {
  if (!generatorChanged) return "not needed";
  const runs = jobs.filter((job) => job.name.includes("check-project"));
  if (runs.length > 0 && runs.every((job) => job.conclusion === "success")) return "passed in CI";
  return byHand ? "passed by hand" : "missing";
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
  checkProject: ReturnType<typeof checkProject>;
};

/** The checklist of `docs/dev/releases.md`, in Markdown, as it is kept on the commit. */
export function checklistText(checklist: Checklist) {
  const { from, to, run, jobs, pullRequests, migrations, revision } = checklist;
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
    `   \`check-project\`: ${checklist.checkProject}.`,
  ];
  if (migrations.length === 0) {
    lines.push("3. **Migrations**: none.");
  } else {
    lines.push(`3. **Migrations**: ${migrations.length}.`);
    for (const { name, sql } of migrations) {
      const toRead = statementsToRead(sql);
      lines.push(`   - \`${name}\`: ${toRead.length ? "can touch existing rows" : "only adds"}`);
      for (const statement of toRead) {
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
  let failures = 0;
  const minutes = () => (Date.now() - start) / 60_000;
  let announced = false;
  for (;;) {
    let run: Run | undefined;
    try {
      run = runOfDev(sha);
      failures = 0;
    } catch (error) {
      failures += 1;
      if (failures === FAILED_READS) throw error;
      await sleep(POLL_SECONDS * 1000);
      continue;
    }
    if (run && verdict(run) !== "wait") return run;
    if (!run && minutes() > RUN_APPEARS_MINUTES) {
      // The merge queue pushes several merges at once: only the last one gets a run.
      throw new Error(`The CI never ran on ${sha} in dev: promote one it ran on, by its name.`);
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

const jobsOf = (run: Run) =>
  (github(`actions/runs/${run.id}/jobs?per_page=100`) as { jobs: Job[] }).jobs;

/**
 * The run of dev whose tests all passed on the commit. A run that is red only because its
 * promotion failed is good for a promotion by hand: its `gate` says so.
 */
async function greenRun(sha: string, ownRun: string | undefined) {
  const run = ownRun ? (github(`actions/runs/${ownRun}`) as Run) : await finishedRun(sha);
  if (!ownRun && verdict(run) === "green") return run;
  const failedPromotion = ownRun || run.conclusion === "failure";
  if (failedPromotion && gatePassed(jobsOf(run))) return run;
  throw new Error(
    `The CI of dev is ${run.conclusion} on ${sha}, nothing promoted: ${run.html_url}`,
  );
}

function readChecklist(from: string, to: string, run: Run, byHand: boolean): Checklist {
  const revision = (sha: string) =>
    /ADMIN_REVISION = (\d+)/.exec(fileAt(sha, REVISION_FILE))?.[1] ?? "unknown";
  const jobs = jobsOf(run).filter((job) => job.name !== PROMOTE_JOB);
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
        const [subject = "", body = ""] = entry.split("\t");
        return titleOfMerge(subject, body);
      }),
    migrations: changed
      .filter((file) => file.startsWith(`${MIGRATIONS}/`) && file.endsWith(".sql"))
      .map((file) => ({
        name: file.slice(MIGRATIONS.length + 1).replace(/\/migration\.sql$/, ""),
        sql: fileAt(to, file),
      })),
    revision: { before: revision(from), after: revision(to) },
    checkProject: checkProject(
      changed.some((file) => file.startsWith("packages/generator/")),
      jobs,
      byHand,
    ),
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

/** Where staging is, once it is sure that it can go forward to a commit of dev. */
function startOf(to: string) {
  git(
    "fetch",
    "origin",
    "+refs/heads/dev:refs/remotes/origin/dev",
    "+refs/heads/staging:refs/remotes/origin/staging",
  );
  const from = git("rev-parse", "origin/staging");
  if (isAncestor(to, from)) return undefined;
  if (!isAncestor(to, "origin/dev")) throw new Error(`${to} is not in dev.`);
  if (!isAncestor(from, to))
    throw new Error("staging has commits that dev lacks: stop and report.");
  return from;
}

function startStagingWorkflows() {
  for (const workflow of STAGING_WORKFLOWS) {
    const path = `repos/${REPOSITORY}/actions/workflows/${workflow}/dispatches`;
    execFileSync("gh", ["api", "--method", "POST", path, "-f", "ref=staging"]);
  }
}

/** Pushes, and takes the checklist back if that fails: the error of the push is the one thrown. */
export function pushOrTakeBack(push: () => void, takeBack: () => void, link: string) {
  try {
    push();
  } catch (error) {
    try {
      takeBack();
    } catch {
      console.error(`The checklist could not be taken back, delete it by hand: ${link}`);
    }
    throw error;
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      "dry-run": { type: "boolean", default: false },
      "check-project-passed": { type: "boolean", default: false },
      run: { type: "string" },
    },
  });
  git("fetch", "origin", "+refs/heads/dev:refs/remotes/origin/dev");
  const to = git("rev-parse", "--verify", `${positionals[0] ?? "origin/dev"}^{commit}`);
  const already = `staging already has ${to.slice(0, 8)}: nothing to promote.`;
  if (!startOf(to)) {
    console.log(already);
    // The job run again after a start that failed: the push is done, not what follows it.
    const again = values.run && !values["dry-run"] && git("rev-parse", "origin/staging") === to;
    if (again) startStagingWorkflows();
    return;
  }

  const run = await greenRun(to, values.run);
  // Read again: another promotion may have ended during the wait.
  const from = startOf(to);
  if (!from) {
    console.log(already);
    return;
  }
  const checklist = readChecklist(from, to, run, values["check-project-passed"]);
  const text = checklistText(checklist);
  console.log(text);
  if (checklist.checkProject === "missing") {
    throw new Error(
      "\nThe generator changed and the CI of dev did not run check-project, nothing promoted: run " +
        "`pnpm --filter @repo/generator check-project` on this commit, then promote it with " +
        "--check-project-passed.",
    );
  }
  if (values["dry-run"]) return;

  // The checklist first: a promotion never goes without it. It is taken back if the push fails.
  const comment = github(`commits/${to}/comments`, { body: text }) as {
    id: number;
    html_url: string;
  };
  pushOrTakeBack(
    // Without force: refused if staging is no longer behind this commit.
    () => git("push", "origin", `${to}:refs/heads/staging`),
    () => execFileSync("gh", ["api", "-X", "DELETE", `repos/${REPOSITORY}/comments/${comment.id}`]),
    comment.html_url,
  );
  if (values.run) startStagingWorkflows();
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
