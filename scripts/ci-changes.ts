/**
 * What a pull request touches, for the CI (`.github/workflows/ci.yml`): the jobs that its change
 * cannot affect are skipped. The full check runs whatever the change; the tests of the console,
 * the e2e, the image and the bootstrap only when they can see it.
 *
 * Printed as `name=value` lines, for `$GITHUB_OUTPUT`. Outside a pull request, everything runs.
 */
import { execFileSync } from "node:child_process";

export type Plan = {
  /** Something other than documentation changed: the image and the bootstrap run. */
  code: boolean;
  /** The tests of the console (`@repo/web#test`) can see the change. */
  web: boolean;
  /** The e2e (`@repo/e2e#e2e`) can see the change. */
  e2e: boolean;
  /** The monorepo that the generator writes can change: it is generated, and checked whole. */
  generator: boolean;
};

const EVERYTHING: Plan = { code: true, web: true, e2e: true, generator: true };

/**
 * Files that turbo does not read as an input of a task, yet which change how every task runs:
 * the versions of the catalog, the scripts of the root, the CI itself.
 */
function changesEverything(file: string) {
  return (
    ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", ".npmrc"].includes(file) ||
    file === ".github/workflows/ci.yml" ||
    file.startsWith(".github/actions/")
  );
}

/**
 * Files that no app reads: the documentation, the Markdown of the root and the READMEs of the
 * workspaces, the rest of `.github`. Markdown elsewhere can be code: the console imports
 * `locales/<language>/versions.md` and the user guide (`docs/user`), the generator copies its
 * `base/`.
 */
function isDocumentation(file: string) {
  return (
    (file.startsWith("docs/") && !isGuide(file)) ||
    /^[^/]+\.md$/.test(file) ||
    /^(apps|packages|tooling)\/[^/]+\/README\.md$/.test(file) ||
    file.startsWith(".github/")
  );
}

/**
 * The user guide, which the console bundles (#567). Turbo reads it as a file of the root, a
 * package of its own, and never finds the console affected by it.
 */
const isGuide = (file: string) => file.startsWith("docs/user/");

/**
 * What `check-project` reads: the generator with its `base/`, the definition, and the contract of
 * the admin API, which it runs against the answers of the generated apps. The Markdown of the base
 * counts, as the project checks its format; the READMEs of the two packages are in no project.
 *
 * The TypeScript project is the only one the tool generates. An application of another kind is
 * copied from an extension, which is not in this repository.
 */
const isGenerated = (file: string) =>
  (/^packages\/(generator|definition)\//.test(file) && !isDocumentation(file)) ||
  file === "packages/schemas/src/admin.ts";

/** The plan of a pull request, from its files and the tasks turbo finds affected by them. */
export function plan(files: readonly string[], affected: ReadonlySet<string>): Plan {
  if (files.some(changesEverything)) return EVERYTHING;
  const code = files.some((file) => !isDocumentation(file));
  return {
    code,
    web: code && (affected.has("@repo/web#test") || files.some(isGuide)),
    e2e: code && affected.has("@repo/e2e#e2e"),
    generator: files.some(isGenerated),
  };
}

function git(...args: string[]) {
  return execFileSync("git", args, { encoding: "utf8" });
}

function main() {
  let result = EVERYTHING;
  if (process.env.GITHUB_EVENT_NAME === "pull_request") {
    // The CI checks out the merge of the pull request into its base: its first parent is the
    // base, so the diff with it is the change of the pull request alone.
    const files = git("diff", "--name-only", "HEAD^1", "HEAD").split("\n").filter(Boolean);
    const dry = execFileSync(
      "pnpm",
      ["exec", "turbo", "run", "test", "e2e", "--affected", "--dry=json"],
      {
        encoding: "utf8",
        env: { ...process.env, TURBO_SCM_BASE: "HEAD^1", TURBO_SCM_HEAD: "HEAD" },
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    const tasks = (JSON.parse(dry) as { tasks: { taskId: string }[] }).tasks;
    result = plan(files, new Set(tasks.map((task) => task.taskId)));
  }
  for (const [name, value] of Object.entries(result)) console.log(`${name}=${value}`);
}

if (import.meta.main) {
  main();
}
