import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

// The command end to end, as the CI and a person run it: `node scripts/promote.ts`, on real git
// repositories (an origin and a clone) and with a `gh` that answers from files, so that no GitHub
// is called. The decisions are what it must get right: what it refuses, what it pushes, what it
// leaves on the commit, and what it takes back.

const script = join(import.meta.dirname, "promote.ts");
const root = mkdtempSync(join(tmpdir(), "promote-flow-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const gh = `#!/usr/bin/env node
const { appendFileSync, readFileSync, existsSync } = require("node:fs");
const dir = process.env.FAKE_DIR;
const args = process.argv.slice(2);
appendFileSync(dir + "/calls.log", JSON.stringify(args) + "\\n");
const path = args[1] ?? "";
const answer = (value) => process.stdout.write(JSON.stringify(value));
if (path.includes("/actions/workflows/ci.yml/runs")) answer(JSON.parse(readFileSync(dir + "/runs.json", "utf8")));
else if (path.includes("/jobs")) answer({ jobs: JSON.parse(readFileSync(dir + "/jobs.json", "utf8")) });
else if (path.endsWith("/comments") && args.includes("POST")) {
  const { execFileSync } = require("node:child_process");
  require("node:fs").writeFileSync(dir + "/comment.json", readFileSync(0, "utf8"));
  // Where staging is when the checklist is posted, and a promotion that lands at that moment.
  require("node:fs").writeFileSync(
    dir + "/staging-at-post.txt",
    execFileSync("git", ["-C", dir + "/origin.git", "rev-parse", "staging"], { encoding: "utf8" }),
  );
  if (existsSync(dir + "/while-posting.sh")) execFileSync("sh", [dir + "/while-posting.sh"]);
  answer({ id: 41, html_url: "https://github.test/comment/41" });
} else if (args.includes("DELETE")) answer({});
else { console.error("unexpected " + args.join(" ")); process.exit(1); }
`;

type Setup = { dir: string; work: string; origin: string; bin: string };
let setup: Setup;
let count = 0;

function git(cwd: string, ...args: string[]) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.test",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.test",
    },
  });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

function commit(cwd: string, subject: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(cwd, path, ".."), { recursive: true });
    writeFileSync(join(cwd, path), text);
  }
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", subject);
  return git(cwd, "rev-parse", "HEAD");
}

const REVISION = "packages/generator/base/packages/workflow/src/admin.ts";
const revision = (n: number) => ({ [REVISION]: `export const ADMIN_REVISION = ${n};\n` });
const jobs = (...entries: [string, string][]) =>
  entries.map(([name, conclusion]) => ({ name, conclusion }));
const noCheck = jobs(["gate", "success"], ["ci", "success"], ["e2e", "skipped"]);
// The revision file lives in the generator: a promotion that moves it needs check-project.
const green = [...noCheck, ...jobs(["check-project (1)", "success"])];

/** An origin with `staging` at the first commit and `dev` two pull requests ahead. */
function start(options: { conclusion?: string; jobs?: unknown[]; extra?: Record<string, string> }) {
  const dir = join(root, `case-${(count += 1)}`);
  const origin = join(dir, "origin.git");
  const work = join(dir, "work");
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "gh"), gh);
  chmodSync(join(bin, "gh"), 0o755);
  git(dir, "init", "-q", "--bare", "-b", "dev", origin);
  git(dir, "clone", "-q", origin, work);
  git(work, "checkout", "-q", "-b", "dev");
  const base = commit(work, "chore: start", revision(24));
  git(work, "push", "-q", "origin", "dev", `${base}:refs/heads/staging`);
  commit(work, "feat(web): a page (#12)", { "apps/web/page.txt": "page" });
  const head = commit(work, "feat(db): a column (#13)", {
    "packages/db/migrations/1_add/migration.sql": 'ALTER TABLE "a" ADD COLUMN "b" text;\n',
    ...revision(25),
    ...options.extra,
  });
  git(work, "push", "-q", "origin", "dev");
  writeFileSync(
    join(dir, "runs.json"),
    JSON.stringify({
      workflow_runs: [
        {
          id: 7,
          status: "completed",
          conclusion: options.conclusion ?? "success",
          html_url: "https://ci.test/7",
        },
      ],
    }),
  );
  writeFileSync(join(dir, "jobs.json"), JSON.stringify(options.jobs ?? green));
  setup = { dir, work, origin, bin };
  return { base, head };
}

function promote(...args: string[]) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: setup.work,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${setup.bin}:${process.env.PATH}`,
      FAKE_DIR: setup.dir,
      GITHUB_REPOSITORY: "o/r",
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.test",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.test",
    },
  });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const stagingAt = () => git(setup.origin, "rev-parse", "staging");
const calls = () =>
  existsSync(join(setup.dir, "calls.log"))
    ? readFileSync(join(setup.dir, "calls.log"), "utf8")
    : "";
const commentBody = () => JSON.parse(readFileSync(join(setup.dir, "comment.json"), "utf8")).body;

// Each case starts node and a dozen git commands: 4 s on a loaded runner, over the 5 s of a test
// that is not given more, which the case that runs the command twice passed.
describe("promote, end to end", { timeout: 30_000 }, () => {
  it("fast-forwards staging to a green commit, with the checklist on the commit first", () => {
    const { base, head } = start({});
    const done = promote();
    expect(done.status).toBe(0);
    expect(stagingAt()).toBe(head);
    // The checklist is on the commit before staging moves.
    expect(readFileSync(join(setup.dir, "staging-at-post.txt"), "utf8").trim()).toBe(base);
    expect(done.out).toContain(`staging is at ${head.slice(0, 8)}`);
    const body = commentBody();
    expect(body).toContain("feat(web): a page (#12)");
    expect(body).toContain("feat(db): a column (#13)");
    expect(body).toContain("`1_add`: only adds");
    expect(body).toContain("from 24 to 25");
  });

  it("with --dry-run prints the checklist and pushes and posts nothing", () => {
    const { base } = start({});
    const done = promote("--dry-run");
    expect(done.status).toBe(0);
    expect(done.out).toContain("feat(web): a page (#12)");
    expect(stagingAt()).toBe(base);
    expect(existsSync(join(setup.dir, "comment.json"))).toBe(false);
  });

  it("says there is nothing to promote when staging already has the commit", () => {
    const { head } = start({});
    git(setup.work, "push", "-q", "origin", `${head}:refs/heads/staging`);
    const done = promote();
    expect(done.status).toBe(0);
    expect(done.out).toContain("nothing to promote");
    expect(calls()).toBe("");
  });

  it("promotes nothing when the CI of dev is red, and says where", () => {
    const { base } = start({ conclusion: "failure", jobs: jobs(["gate", "failure"]) });
    const done = promote();
    expect(done.status).toBe(1);
    expect(done.err).toContain("nothing promoted: https://ci.test/7");
    expect(stagingAt()).toBe(base);
    expect(existsSync(join(setup.dir, "comment.json"))).toBe(false);
  });

  it("promotes a red run whose gate passed, once its own promotion is the only failure", () => {
    const { head } = start({
      conclusion: "failure",
      jobs: [...green, ...jobs(["promote", "failure"])],
    });
    expect(promote().status).toBe(0);
    expect(stagingAt()).toBe(head);
  });

  it("refuses a commit that dev does not hold", () => {
    const { base } = start({});
    git(setup.work, "checkout", "-q", "-b", "side", base);
    const side = commit(setup.work, "feat: elsewhere", { "side.txt": "x" });
    const done = promote(side);
    expect(done.status).toBe(1);
    expect(done.err).toContain("is not in dev");
    expect(stagingAt()).toBe(base);
  });

  it("stops when staging has commits that dev lacks", () => {
    const { base } = start({});
    git(setup.work, "checkout", "-q", "-b", "other", base);
    const ahead = commit(setup.work, "fix: a hotfix", { "hot.txt": "x" });
    git(setup.work, "push", "-q", "origin", `${ahead}:refs/heads/staging`);
    const done = promote();
    expect(done.status).toBe(1);
    expect(done.err).toContain("staging has commits that dev lacks");
    expect(stagingAt()).toBe(ahead);
  });

  it("refuses a generator change that the CI did not check, unless it was checked by hand", () => {
    const { base } = start({ jobs: noCheck });
    const refused = promote();
    expect(refused.status).toBe(1);
    expect(refused.err).toContain("check-project");
    expect(stagingAt()).toBe(base);
    const byHand = promote("--check-project-passed", "--dry-run");
    expect(byHand.status).toBe(0);
    expect(byHand.out).toContain("passed by hand");
  });

  it("takes the checklist back, and shows the error of the push, when staging refuses it", () => {
    const { base } = start({});
    const hook = join(setup.origin, "hooks", "pre-receive");
    mkdirSync(join(setup.origin, "hooks"), { recursive: true });
    writeFileSync(hook, "#!/bin/sh\necho 'staging is locked' >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    const done = promote();
    expect(done.status).toBe(1);
    expect(done.err).toContain("staging is locked");
    expect(stagingAt()).toBe(base);
    expect(calls()).toContain('"DELETE"');
    expect(calls()).toContain("comments/41");
  });

  it("never forces the push: a promotion that landed meanwhile is kept, and the checklist taken back", () => {
    const { base } = start({});
    git(setup.work, "checkout", "-q", "-b", "other", base);
    const other = commit(setup.work, "fix: lands during the wait", { "other.txt": "x" });
    writeFileSync(
      join(setup.dir, "while-posting.sh"),
      `git -C '${setup.work}' push -q origin ${other}:refs/heads/staging\n`,
    );
    const done = promote();
    expect(done.status).toBe(1);
    expect(stagingAt()).toBe(other);
    expect(calls()).toContain("comments/41");
  });
});
