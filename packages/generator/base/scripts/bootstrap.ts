// pnpm bootstrap: what a fresh clone needs to run. The .env files, with passwords of their own,
// the containers of Postgres and Valkey, and the migrations. Run again, it keeps what exists.
// piece:database
import { execSync, spawnSync } from "node:child_process";
// end piece:database
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

const root = join(import.meta.dirname, "..");

// piece:database
function run(command: string) {
  console.log(`$ ${command}`);
  execSync(command, { cwd: root, stdio: "inherit" });
}
// end piece:database

/** The folders with a .env.example: docker, and the apps and packages that read one. */
function envFolders() {
  const workspaces = [
    // piece:api
    "apps",
    // end piece:api
    "packages",
  ].flatMap((parent) =>
    readdirSync(join(root, parent), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${parent}/${entry.name}`),
  );
  return ["docker", ...workspaces].filter((folder) =>
    existsSync(join(root, folder, ".env.example")),
  );
}

const folders = envFolders();
/** The .env of each folder, read once; none for a folder that has none yet. */
const existing = new Map(
  folders.map((folder) => {
    const path = join(root, folder, ".env");
    return [folder, existsSync(path) ? readFileSync(path, "utf8") : undefined] as const;
  }),
);

const secret = () => randomBytes(24).toString("hex");

/** The hosts of the Postgres of docker/compose.yaml, which publishes its port on 127.0.0.1. */
const DOCKER_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** Whether a URL leads to the Postgres of docker/compose.yaml: another has passwords of its own. */
const toDockerPostgres = (url: URL) =>
  url.protocol.startsWith("postgres") && DOCKER_HOSTS.has(url.hostname.toLowerCase());

/** The password a URL of an existing .env gives the role: what the apps connect with. */
function passwordOf(role: string) {
  for (const content of existing.values()) {
    for (const value of Object.values(parseEnv(content ?? ""))) {
      const url = value === undefined ? null : URL.parse(value);
      if (url && toDockerPostgres(url) && url.username === role && url.password !== "") {
        return decodeURIComponent(url.password);
      }
    }
  }
  return undefined;
}

// The passwords of docker/.env, else those the apps connect with (docker/.env alone was deleted),
// else new ones. After infra:up, 03-role-passwords.sh gives them to the roles: a volume made with
// others follows.
const known = parseEnv(existing.get("docker") ?? "");
const postgres = known.POSTGRES_PASSWORD ?? secret();
const readWrite = known.APP_RW_PASSWORD ?? passwordOf("app_rw") ?? secret();
const readOnly = known.APP_RO_PASSWORD ?? passwordOf("app_ro") ?? secret();

/** A URL of a .env with a role of the project and its password, up to a space or a quote. */
const ROLE_URL = /(postgres(?:ql)?:\/\/(app_rw|app_ro)):[^@\s]*(@[^\s"'`]*)/g;

/**
 * The URLs of a .env that lead to the Postgres of docker/compose.yaml, with the passwords of its
 * roles; one to another Postgres keeps its own. A `$` in a password is no replacement pattern.
 */
const withPasswords = (env: string) =>
  env.replaceAll(ROLE_URL, (whole: string, user: string, role: string, rest: string) => {
    const url = URL.parse(whole);
    if (url === null || !toDockerPostgres(url)) {
      return whole;
    }
    const password = role === "app_rw" ? readWrite : readOnly;
    return `${user}:${encodeURIComponent(password)}${rest}`;
  });

// piece:api
/**
 * The key of the admin API, in development: the same for every app, as the console of the
 * platform links Local with one key; the one an app already has, or a new one. In
 * production, each app is given its own by its host.
 */
const ADMIN_KEY = /^ADMIN_API_KEY=(.*)$/m;
const localKey =
  [...existing.values()]
    .map((content) => ADMIN_KEY.exec(content ?? "")?.[1]?.trim() ?? "")
    .find((key) => key !== "") ?? secret();

/**
 * How the applications call each other: the secret they share, the
 * same in each .env, the one an app already has or a new one; and the address of each other app on
 * this machine, `APP_URL_<ID>`, from the PORT of its .env.example. A value already set stays.
 */
const APPS_SECRET = /^APPS_SECRET=(.*)$/m;
const appsSecret =
  [...existing.values()]
    .map((content) => APPS_SECRET.exec(content ?? "")?.[1]?.trim() ?? "")
    .find((value) => value !== "") ?? secret();
const appAddresses = folders.flatMap((folder) => {
  if (!folder.startsWith("apps/")) return [];
  const port = /^PORT=(\d+)\s*$/m.exec(readFileSync(join(root, folder, ".env.example"), "utf8"));
  const id = folder.slice("apps/".length);
  const name = `APP_URL_${id.toUpperCase().replaceAll("-", "_")}`;
  return port ? [{ folder, name, url: `http://localhost:${port[1]}` }] : [];
});

/** The .env of an app, with the secret of the applications and the addresses of the others. */
function withApps(folder: string, example: string, env: string) {
  if (!APPS_SECRET.test(example)) return env;
  let next = env;
  const kept = APPS_SECRET.exec(next)?.[1]?.trim();
  if (kept === undefined) {
    next = `${next.trimEnd()}\nAPPS_SECRET=${appsSecret}\n`;
  } else if (kept === "") {
    next = next.replace(APPS_SECRET, () => `APPS_SECRET=${appsSecret}`);
  }
  for (const other of appAddresses) {
    if (other.folder !== folder && !new RegExp(`^${other.name}=`, "m").test(next)) {
      next = `${next.trimEnd()}\n${other.name}=${other.url}\n`;
    }
  }
  return next;
}
/**
 * The keys an app needs and nobody has to choose, made once and kept: API_KEY, for its routes
 * marked `access: key`, its own; and the secrets its extensions ask to generate
 * (`neithly-studio.extensions.json`), the same in every app that has the extension.
 */
// A project made before the rename to Neithly Studio still holds its lock under the old name.
const OLD_lockFile = join(root, "nocode.extensions.json");
const currentLockFile = join(root, "neithly-studio.extensions.json");
const lockFile = existsSync(currentLockFile) ? currentLockFile : OLD_lockFile;
const lock: {
  extensions?: Record<
    string,
    { apps: string[]; env: { name: string; secret: boolean; generate?: number }[] }
  >;
} = existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, "utf8")) : {};
const shared = new Map<string, string>();

const valueIn = (content: string | undefined, name: string) =>
  new RegExp(`^${name}=(.*)$`, "m").exec(content ?? "")?.[1]?.trim() ?? "";

function withSecrets(folder: string, example: string, env: string) {
  const app = folder.slice("apps/".length);
  const wanted: [string, () => string][] = [];
  if (/^API_KEY=/m.test(example)) wanted.push(["API_KEY", secret]);
  for (const extension of Object.values(lock.extensions ?? {})) {
    if (!folder.startsWith("apps/") || !extension.apps.includes(app)) continue;
    for (const { name, generate } of extension.env) {
      // The lengths a manifest may ask: the lock is a file anyone may write.
      if (generate === undefined || generate < 16 || generate > 128) continue;
      wanted.push([
        name,
        () => {
          const value =
            shared.get(name) ??
            [...existing.values()].map((content) => valueIn(content, name)).find(Boolean) ??
            randomBytes(generate).toString("hex");
          shared.set(name, value);
          return value;
        },
      ]);
    }
  }
  let next = env;
  for (const [name, make] of wanted) {
    if (valueIn(next, name) !== "") continue;
    const line = `${name}=${make()}`;
    const empty = new RegExp(`^${name}=.*$`, "m");
    next = empty.test(next) ? next.replace(empty, () => line) : `${next.trimEnd()}\n${line}\n`;
  }
  return next;
}
// end piece:api

for (const folder of folders) {
  const target = join(root, folder, ".env");
  const example = readFileSync(join(root, folder, ".env.example"), "utf8");
  const kept = existing.get(folder);
  if (kept !== undefined) {
    // Its URLs to the Postgres of docker/compose.yaml take the passwords the roles are given: those
    // of docker/.env, which differ when an earlier bootstrap wrote docker/.env again on its own.
    // A URL to another Postgres stays as it is.
    // piece:api
    let env = withPasswords(kept);
    // end piece:api
    // piece:!api
    const env = withPasswords(kept);
    // end piece:!api
    if (env !== kept) {
      console.log(`Gave ${folder}/.env the passwords of docker/.env`);
    }
    // piece:api
    // An app made before the admin API gets its key, and keeps the rest; one made when each app
    // had a key of its own takes that of the others. A key left empty on purpose closes the admin
    // API: it stays so.
    const key = ADMIN_KEY.exec(env)?.[1]?.trim();
    if (ADMIN_KEY.test(example) && key === undefined) {
      env = `${env.trimEnd()}\nADMIN_API_KEY=${localKey}\n`;
      console.log(`Added the key of the admin API to ${folder}/.env`);
    } else if (key !== undefined && key !== "" && key !== localKey) {
      env = env.replace(ADMIN_KEY, () => `ADMIN_API_KEY=${localKey}`);
      console.log(`Gave ${folder}/.env the key of the admin API of the other apps`);
    }
    const keyed = withSecrets(folder, example, env);
    if (keyed !== env) {
      env = keyed;
      console.log(`Gave ${folder}/.env the keys it lacked`);
    }
    const linked = withApps(folder, example, env);
    if (linked !== env) {
      env = linked;
      console.log(`Gave ${folder}/.env the secret and the addresses of the other apps`);
    }
    // end piece:api
    if (env === kept) {
      console.log(`Kept ${folder}/.env`);
    } else {
      writeFileSync(target, env);
    }
    continue;
  }
  const env = withPasswords(
    example
      // piece:api
      .replace(ADMIN_KEY, () => `ADMIN_API_KEY=${localKey}`)
      // end piece:api
      .replace(/^POSTGRES_PASSWORD=.*$/m, () => `POSTGRES_PASSWORD=${postgres}`)
      .replace(/^APP_RW_PASSWORD=.*$/m, () => `APP_RW_PASSWORD=${readWrite}`)
      .replace(/^APP_RO_PASSWORD=.*$/m, () => `APP_RO_PASSWORD=${readOnly}`),
  );
  // piece:api
  writeFileSync(target, withApps(folder, example, withSecrets(folder, example, env)));
  // end piece:api
  // piece:!api
  writeFileSync(target, env);
  // end piece:!api
  console.log(`Created ${folder}/.env`);
}

// piece:database
// Asked first: without it, `infra:up` ends on the stack trace of a command that failed.
if (spawnSync("docker", ["info"], { stdio: "ignore" }).status !== 0) {
  console.error(
    "Docker does not answer. Start Docker, then run pnpm bootstrap again: it keeps the .env files it wrote.",
  );
  process.exit(1);
}
const compose =
  "docker compose -f docker/compose.yaml exec -T postgres /docker-entrypoint-initdb.d";
run("pnpm infra:up");
// Again: it brings back the database of the tests if it was dropped, and leaves what exists.
run(`${compose}/02-test-database.sh`);
// The roles take the passwords of docker/.env, before anything connects with them.
run(`${compose}/03-role-passwords.sh`);
const migrations = join(root, "packages", "db", "migrations");
const hasMigrations =
  existsSync(migrations) &&
  readdirSync(migrations, { withFileTypes: true }).some((entry) => entry.isDirectory());
if (!hasMigrations) {
  run("pnpm --filter @repo/db db:generate --name init");
}
run("pnpm --filter @repo/db db:migrate");
run("pnpm --filter @repo/db db:migrate:test");
// end piece:database
// piece:api
console.log("\nReady: pnpm turbo run dev.");
console.log(
  "The key of the admin API is ADMIN_API_KEY, the same in the .env of each app: the console of the platform links Local with it.",
);
// end piece:api
// piece:!api
console.log("\nReady.");
// end piece:!api
