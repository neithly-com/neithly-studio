/**
 * What a workflow that calls another one must grant it. GitHub refuses a whole run at its start
 * (`startup_failure`, no job, no log) when a job of a called workflow asks for more than the job
 * that calls it: `release.yml` called `desktop.yml` with `contents: write`, a job of which asked for
 * `actions: read` too, and the first release never ran, though the job that asked was skipped. A
 * pull request does not run `release.yml`, so only a check of the files can see it before a merge.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { parse } from "yaml";

const LEVELS = ["none", "read", "write"] as const;
type Level = (typeof LEVELS)[number];
type Scopes = Record<string, Level>;

type Job = { permissions?: unknown; uses?: string };
export type Workflow = { permissions?: unknown; jobs?: Record<string, Job> };

/** Every scope of the token of a workflow, for `read-all` and `write-all`. */
const SCOPES = [
  "actions",
  "attestations",
  "checks",
  "contents",
  "deployments",
  "discussions",
  "id-token",
  "issues",
  "models",
  "packages",
  "pages",
  "pull-requests",
  "security-events",
  "statuses",
];

/** The scopes a `permissions` key gives; undefined when it is not there (the default of the repository). */
function scopesOf(permissions: unknown): Scopes | undefined {
  if (permissions === undefined) return undefined;
  if (permissions === "read-all" || permissions === "write-all") {
    const level: Level = permissions === "read-all" ? "read" : "write";
    return Object.fromEntries(SCOPES.map((scope) => [scope, level]));
  }
  return (permissions ?? {}) as Scopes;
}

const rank = (level: Level | undefined) => LEVELS.indexOf(level ?? "none");

/** What each job of a workflow can do: its own `permissions`, else those of the workflow. */
function jobScopes(workflow: Workflow, job: Job) {
  return scopesOf(job.permissions ?? workflow.permissions);
}

/**
 * The permissions that a job of `callee` asks for and the job of `caller` that calls it does not
 * give, as `job: scope: level`. A job that states none takes the default of the repository, which
 * this cannot know: it is left out.
 */
export function missingPermissions(caller: Workflow, callerJob: string, callee: Workflow) {
  const given = jobScopes(caller, caller.jobs![callerJob]!);
  if (!given) return [];
  const missing: string[] = [];
  for (const [name, job] of Object.entries(callee.jobs ?? {})) {
    const asked = jobScopes(callee, job);
    if (!asked) continue;
    for (const [scope, level] of Object.entries(asked)) {
      if (rank(level) > rank(given[scope])) missing.push(`${name}: ${scope}: ${level}`);
    }
  }
  return missing;
}

const LOCAL = /^\.\/\.github\/workflows\/(?<file>[^/@]+\.ya?ml)$/;

/** Every call of a workflow of the repository by another, with what the called one lacks. */
export function lackingCalls(folder: string) {
  const workflows = new Map(
    readdirSync(folder)
      .filter((file) => /\.ya?ml$/.test(file))
      .map((file) => [file, parse(readFileSync(join(folder, file), "utf8")) as Workflow]),
  );
  const lacking: { caller: string; job: string; callee: string; missing: string[] }[] = [];
  for (const [file, workflow] of workflows) {
    for (const [name, job] of Object.entries(workflow.jobs ?? {})) {
      const callee = LOCAL.exec(job.uses ?? "")?.groups!.file;
      if (!callee) continue;
      const called = workflows.get(callee);
      if (!called) {
        lacking.push({ caller: file, job: name, callee, missing: ["the workflow does not exist"] });
        continue;
      }
      const missing = missingPermissions(workflow, name, called);
      if (missing.length > 0) lacking.push({ caller: file, job: name, callee, missing });
    }
  }
  return lacking;
}
