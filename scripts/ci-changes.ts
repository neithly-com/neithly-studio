/**
 * What a pull request touches, for the CI (`.github/workflows/ci.yml`): the jobs that its change
 * cannot affect are skipped. The full check runs whatever the change; the tests of the console,
 * the e2e, the image and the bootstrap only when they can see it.
 *
 * Printed as `name=value` lines, for `$GITHUB_OUTPUT`. Outside a pull request, everything runs.
 */
import { execFileSync } from "node:child_process";

export type Plan = {
  /** The image of the tool (`Dockerfile`) can change. */
  image: boolean;
  /** The quick start of a fresh clone (`pnpm bootstrap`, the tests of db and queue) can see it. */
  bootstrap: boolean;
  /** The tests of the console (`@repo/web#test`) can see the change. */
  web: boolean;
  /** The e2e (`@repo/e2e#e2e`) can see the change. */
  e2e: boolean;
  /** The monorepo that the generator writes can change: it is generated, and checked whole. */
  generator: boolean;
};

const EVERYTHING: Plan = {
  image: true,
  bootstrap: true,
  web: true,
  e2e: true,
  generator: true,
};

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
 * It also adds an extension to an API: what writes it there, and the runtime it runs on, count too.
 *
 * The TypeScript project is the only one the tool generates. An application of another kind is
 * copied from an extension, which is not in this repository.
 */
const isGenerated = (file: string) =>
  (/^packages\/(generator|definition|extensions|extension-sdk)\//.test(file) &&
    !isDocumentation(file)) ||
  file === "packages/schemas/src/admin.ts";

/** The apps the `Dockerfile` builds: turbo finds them affected by their packages too. */
const IMAGE_BUILDS = ["@repo/api#build", "@repo/web#build", "@repo/executor#build"];

/**
 * What the image takes and turbo does not see through those builds: the `Dockerfile` itself, the
 * apps it copies as they are, and the files of the root it names. A new `COPY` belongs here.
 */
const isImageFile = (file: string) =>
  [
    "Dockerfile",
    ".dockerignore",
    "turbo.json",
    "LICENSE",
    "scripts/image-shared-store.sh",
    "scripts/image-generated-project.sh",
  ].includes(file) ||
  /^apps\/(supervisor|updater)\//.test(file) ||
  file.startsWith("docker/licenses/") ||
  isGuide(file);

/** A test, which no image runs. The bootstrap runs some, so it still counts them. */
const isTest = (file: string) => /\.(test|spec)\.tsx?$/.test(file);

/** The packages the bootstrap job tests against the infrastructure it started. */
const BOOTSTRAP_TESTS = ["@repo/db#test", "@repo/queue#test"];

/** What `pnpm bootstrap` reads besides those packages: itself, Docker and the .env examples. */
const isBootstrapFile = (file: string) =>
  file === "turbo.json" ||
  file === "scripts/bootstrap.ts" ||
  file.startsWith("docker/") ||
  file.endsWith(".env.example");

/**
 * The plan of a pull request, from its files and the tasks turbo finds affected by them. `builds`
 * is asked apart from the tests: with the e2e, turbo would list the builds they depend on.
 */
export function plan(
  files: readonly string[],
  affected: ReadonlySet<string>,
  builds: ReadonlySet<string>,
): Plan {
  if (files.some(changesEverything)) return EVERYTHING;
  const read = files.filter((file) => !isDocumentation(file));
  const code = read.length > 0;
  return {
    // LICENSING.md is Markdown of the root, yet the image carries it.
    image:
      files.includes("LICENSING.md") ||
      (read.some((file) => !isTest(file)) &&
        (IMAGE_BUILDS.some((task) => builds.has(task)) || read.some(isImageFile))),
    bootstrap:
      code && (BOOTSTRAP_TESTS.some((task) => affected.has(task)) || read.some(isBootstrapFile)),
    web: code && (affected.has("@repo/web#test") || files.some(isGuide)),
    e2e: code && affected.has("@repo/e2e#e2e"),
    generator: files.some(isGenerated),
  };
}

function git(...args: string[]) {
  return execFileSync("git", args, { encoding: "utf8" });
}

/** The tasks turbo runs for `tasks`, limited to what the pull request affects. */
function affectedTasks(...tasks: string[]) {
  const dry = execFileSync("pnpm", ["exec", "turbo", "run", ...tasks, "--affected", "--dry=json"], {
    encoding: "utf8",
    env: { ...process.env, TURBO_SCM_BASE: "HEAD^1", TURBO_SCM_HEAD: "HEAD" },
    maxBuffer: 64 * 1024 * 1024,
  });
  const listed = (JSON.parse(dry) as { tasks: { taskId: string }[] }).tasks;
  return new Set(listed.map((task) => task.taskId));
}

function main() {
  let result = EVERYTHING;
  if (process.env.GITHUB_EVENT_NAME === "pull_request") {
    // The CI checks out the merge of the pull request into its base: its first parent is the
    // base, so the diff with it is the change of the pull request alone.
    const files = git("diff", "--name-only", "--no-renames", "HEAD^1", "HEAD")
      .split("\n")
      .filter(Boolean);
    result = plan(files, affectedTasks("test", "e2e"), affectedTasks("build"));
  }
  for (const [name, value] of Object.entries(result)) console.log(`${name}=${value}`);
}

if (import.meta.main) {
  main();
}
