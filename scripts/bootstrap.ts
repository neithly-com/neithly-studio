// Sets up a checkout: pnpm bootstrap [name]
// Every run names the project, completes the .env files, starts the infrastructure and migrates.
import { execFileSync, execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { parseArgs, parseEnv } from "node:util";

const TEMPLATE_NAME = "template-monorepo";

/** The folders whose .env the script writes: those with a .env.example, generated apps too. */
export function envDirs(root: string) {
  const workspaces = ["apps", "packages"].flatMap((parent) =>
    readdirSync(join(root, parent), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${parent}/${entry.name}`)
      .sort(),
  );
  return ["docker", ...workspaces].filter((dir) => existsSync(join(root, dir, ".env.example")));
}

/**
 * The name given, or else: the folder name for a fresh copy of the template, the current name
 * for a project bootstrapped before (a clone or a worktree elsewhere keeps it). Lowercase
 * letters, digits and dashes, as Docker wants.
 */
export function projectName(given: string | undefined, current: string, folder: string) {
  return (given ?? (current === TEMPLATE_NAME ? folder : current))
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * A secret several apps share, as the API and the executor share EXECUTOR_SECRET: the value one
 * of their .env files holds already, in the first of `roots` that has one, or a new one. Two
 * apps given two values would refuse each other.
 */
export function sharedSecret(roots: string[], dirs: string[], name: string) {
  for (const root of roots) {
    for (const dir of dirs) {
      const target = join(root, dir, ".env");
      const value = existsSync(target) ? parseEnv(readFileSync(target, "utf8"))[name] : undefined;
      if (value) {
        return value;
      }
    }
  }
  return randomBytes(32).toString("hex");
}

function packageName(root: string) {
  try {
    return (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { name?: string }).name;
  } catch {
    // A worktree whose folder is gone, or a bare repository.
    return undefined;
  }
}

/**
 * The other worktrees of the repository that hold the project `name` (by default, that of
 * `root`), by the name of their package.json: the Docker project, so the containers and the
 * volumes they share with this one. None when git cannot tell.
 */
export function otherCheckouts(root: string, name = packageName(root)) {
  if (!name) {
    return [];
  }
  let listed: string;
  try {
    listed = execFileSync("git", ["worktree", "list", "--porcelain"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return [];
  }
  return listed
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length).trim())
    .filter((path) => !samePath(root, path) && packageName(path) === name);
}

/** Through the links of the paths, as git names them. */
function samePath(a: string, b: string) {
  try {
    return relative(realpathSync(a), realpathSync(b)) === "";
  } catch {
    return false;
  }
}

/** The volume of docker/compose.yaml that Postgres initialized with the passwords of docker/.env. */
const POSTGRES_VOLUME = "postgres-data";

/** How long Docker may take to answer: one that is starting or stuck does not answer at all. */
const DOCKER_TIMEOUT = 30_000;

/**
 * Whether Docker holds the Postgres volume of the project `name`. Undefined when Docker does not
 * answer, in `timeout` milliseconds.
 */
export function hasPostgresVolume(name: string, timeout = DOCKER_TIMEOUT) {
  const volume = `${name}_${POSTGRES_VOLUME}`;
  try {
    return execSync(`docker volume ls -q --filter "name=^${volume}$"`, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout,
    })
      .split("\n")
      .some((line) => line.trim() === volume);
  } catch {
    return undefined;
  }
}

/**
 * The first of `roots` whose docker/.env holds the passwords the Postgres volume of `name` was
 * initialized with: this checkout, or another worktree of the project, which shares its
 * containers and its volumes. None for a project without a volume yet. Without one, a volume
 * that exists would refuse new passwords: it stops there.
 */
export function passwordsSource(roots: string[], name: string, hasVolume = hasPostgresVolume) {
  const source = roots.find((root) => existsSync(join(root, "docker", ".env")));
  if (source !== undefined) {
    return source;
  }
  const volume = `${name}_${POSTGRES_VOLUME}`;
  const exists = hasVolume(name);
  if (exists === undefined) {
    throw new Error(
      "Docker does not answer, and no docker/.env tells the passwords of the database: " +
        "start Docker, then run pnpm bootstrap again.",
    );
  }
  if (exists) {
    throw new Error(
      `The volume ${volume} exists, but no docker/.env, here or in another worktree of ` +
        `${name}, holds the passwords it was initialized with: new ones would lock the apps ` +
        "out of the database. Put back the docker/.env of the checkout that made it, or " +
        `remove the volume and its data (docker compose -p ${name} down, then docker volume ` +
        `rm ${volume}), then run pnpm bootstrap again.`,
    );
  }
  return undefined;
}

/** An existing .env with the variables of `env`, its example filled in, that it lacks. */
export function completeEnv(existing: string, env: string) {
  const present = parseEnv(existing);
  const missing: string[] = [];
  const added: string[] = [];
  for (const line of env.split("\n")) {
    const key = /^([A-Z0-9_]+)=/.exec(line)?.[1];
    if (key !== undefined && !(key in present)) {
      added.push(line);
      missing.push(key);
    }
  }
  return { missing, text: `${existing.trimEnd()}\n${added.join("\n")}\n` };
}

async function bootstrap() {
  const root = join(import.meta.dirname, "..");
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log("Usage: pnpm bootstrap [name]");
    return;
  }

  function run(command: string) {
    execSync(command, { cwd: root, stdio: "inherit" });
  }

  function edit(path: string, change: (text: string) => string) {
    const file = join(root, path);
    writeFileSync(file, change(readFileSync(file, "utf8")));
  }

  const currentName = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).name as string;
  const name = projectName(positionals[0], currentName, basename(root));
  if (!name) {
    throw new Error("The project name needs a letter or a digit.");
  }

  // Before anything changes: a refusal leaves the copy as it was.
  const roots = [root, ...otherCheckouts(root, name)];
  const envSource = passwordsSource(roots, name);

  // Project name: root package and Docker project.
  edit("package.json", (text) => text.replace(/"name": "[^"]+"/, `"name": "${name}"`));
  edit("docker/compose.yaml", (text) => text.replace(/^name: .+$/m, `name: ${name}`));

  // .env files. An existing docker/.env keeps its values: the database volume was
  // initialized with them. A new worktree takes those of another one.
  if (envSource !== undefined && envSource !== root) {
    console.log(`Passwords of the database from ${envSource}, another worktree of ${name}`);
  }
  const known =
    envSource === undefined
      ? {}
      : parseEnv(readFileSync(join(envSource, "docker", ".env"), "utf8"));
  const secret = () => randomBytes(24).toString("hex");
  const db = known.APP_DB ?? name.replaceAll("-", "_");
  const rw = known.APP_RW_PASSWORD ?? secret();
  const ro = known.APP_RO_PASSWORD ?? secret();
  const postgres = known.POSTGRES_PASSWORD ?? secret();
  const generated: [RegExp, string][] = [
    [/^POSTGRES_PASSWORD=.*$/m, `POSTGRES_PASSWORD=${postgres}`],
    [/^APP_RW_PASSWORD=.*$/m, `APP_RW_PASSWORD=${rw}`],
    [/^APP_RO_PASSWORD=.*$/m, `APP_RO_PASSWORD=${ro}`],
    [/^APP_DB=.*$/m, `APP_DB=${db}`],
    // The platform's own: the key that seals the admin keys of the projects' environments, in
    // the database the worktrees share. Another key opens none of them.
    [
      /^ENVIRONMENT_KEYS_SECRET=.*$/m,
      `ENVIRONMENT_KEYS_SECRET=${sharedSecret(roots, ["apps/api"], "ENVIRONMENT_KEYS_SECRET")}`,
    ],
    // The API sends it with each request to the executor, which refuses any other: the two
    // apps of this checkout only.
    [
      /^EXECUTOR_SECRET=.*$/m,
      `EXECUTOR_SECRET=${sharedSecret([root], ["apps/api", "apps/executor"], "EXECUTOR_SECRET")}`,
    ],
    // The executor makes the database of each project's Dev with the superuser of dev.
    [/\/\/postgres:[^@]*@([^/]+)\/postgres$/gm, `//postgres:${postgres}@$1/postgres`],
    [/\/\/app_rw:[^@]*@([^/]+)\/app$/gm, `//app_rw:${rw}@$1/${db}`],
    [/\/\/app_ro:[^@]*@([^/]+)\/app$/gm, `//app_ro:${ro}@$1/${db}`],
  ];

  for (const dir of envDirs(root)) {
    const target = join(root, dir, ".env");
    const env = generated.reduce(
      (text, [pattern, value]) => text.replace(pattern, value),
      readFileSync(join(root, dir, ".env.example"), "utf8"),
    );
    if (!existsSync(target)) {
      writeFileSync(target, env);
      console.log(`Created ${dir}/.env`);
      continue;
    }
    // Keep the existing values; add the variables introduced since.
    const { missing, text } = completeEnv(readFileSync(target, "utf8"), env);
    if (missing.length === 0) {
      console.log(`Kept ${dir}/.env`);
      continue;
    }
    writeFileSync(target, text);
    console.log(`Completed ${dir}/.env: ${missing.join(", ")}`);
  }

  run("pnpm infra:up");
  // On a volume older than the database of the tests, the script was never run.
  run(
    "docker compose -f docker/compose.yaml exec -T postgres /docker-entrypoint-initdb.d/02-test-database.sh",
  );
  run("pnpm --filter @repo/db db:migrate");
  run("pnpm --filter @repo/db db:migrate:test");

  console.log(`\n${name} is ready: pnpm turbo run dev.`);
}

// Imported by its tests, it does nothing.
if (import.meta.main) {
  try {
    await bootstrap();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
