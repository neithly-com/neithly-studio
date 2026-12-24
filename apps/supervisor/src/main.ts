import { chmod, chown, mkdir, readFile, stat, writeFile } from "node:fs/promises";

import {
  type Account,
  bootstrapSql,
  PATHS,
  PORTS,
  parsePasswd,
  pgHba,
  services,
  valkeyAcl,
  valkeyConfig,
} from "#src/config";
import {
  checkDataNotNewer,
  dataStorage,
  GuardError,
  imageMigration,
  storageWarning,
  takeVolumeLock,
  writeStamp,
} from "#src/guard";
import { listening, run, runOrFail, waitFor } from "#src/run";
import { loadSecrets } from "#src/secrets";
import { stopInOrder, Supervised, TIMING } from "#src/supervise";
import { killAllOf, projectUids } from "#src/sweep";

/**
 * The process the image runs, under tini (ADR 0021): it makes the secrets and the folders of
 * the volume the first time, starts Postgres and Valkey, then the executor, the API and Caddy,
 * starts again any that stops, and stops them all in order when the container stops.
 */

function log(message: string) {
  console.log(`[supervisor] ${message}`);
}

/** Where each service listens; Caddy on 80 whatever the site, to redirect to https too. */
const PORT_OF: Record<string, number> = { ...PORTS, caddy: 80 };

/** How long a service may take to stop before it is killed. */
const STOP_TIMEOUT_MS = 8_000;

async function apiHealthy() {
  try {
    return (await fetch(`http://127.0.0.1:${PORTS.api}/health`)).ok;
  } catch {
    return false;
  }
}

async function exists(path: string) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** A folder of the volume, its owner's alone. */
async function folder(path: string, owner: Account | undefined, mode: number) {
  await mkdir(path, { recursive: true });
  await chown(path, owner?.uid ?? 0, owner?.gid ?? 0);
  await chmod(path, mode);
}

/** A file of configuration, its owner's alone: written again at each start. */
async function file(path: string, text: string, owner: Account) {
  await writeFile(path, text, { mode: 0o600 });
  await chown(path, owner.uid, owner.gid);
  await chmod(path, 0o600);
}

async function main() {
  const passwd = parsePasswd(await readFile("/etc/passwd", "utf8"));
  const user = (name: string) => {
    const account = passwd.get(name);
    if (!account) throw new Error(`The image has no user ${name}`);
    return account;
  };
  const users = {
    postgres: user("postgres"),
    valkey: user("valkey"),
    tool: user("neithly-studio"),
    caddy: user("caddy"),
  };

  // Before anything of the volume is touched: no other container on it, and no data newer than
  // this image. A refusal here changes nothing.
  const storage = storageWarning(
    dataStorage(await readFile("/proc/self/mountinfo", "utf8").catch(() => "")),
  );
  if (storage) log(`WARNING: ${storage}`);
  await mkdir(PATHS.data, { recursive: true });
  await takeVolumeLock(PATHS.lock);
  const migration = await imageMigration(PATHS.migrations);
  await checkDataNotNewer(PATHS.stamp, migration);

  // The volume: readable by all at its top, each folder its owner's.
  await folder(PATHS.data, undefined, 0o755);
  await folder(PATHS.postgres, users.postgres, 0o700);
  await folder(PATHS.valkey, users.valkey, 0o700);
  await folder(PATHS.caddy, users.caddy, 0o700);
  // The executor makes a folder for each project, its user's alone.
  await folder(PATHS.workspaces, undefined, 0o711);
  // The tools of the extensions, which the executor installs: run by the users of every project.
  await folder(PATHS.toolchains, undefined, 0o755);
  // The extensions, which the API imports and the executor reads.
  await folder(PATHS.extensions, users.tool, 0o755);

  // Made the first time, or added to the file of an older image: either way, the copy kept apart
  // lacks them.
  const { secrets, made } = await loadSecrets(PATHS.secrets);
  if (made) {
    log(`new secrets written in ${PATHS.secrets}: keep a copy of it apart from the server`);
  }

  // Read each time: the executor makes the users of the projects while the tool runs.
  const stopProjects = async () =>
    killAllOf(projectUids(parsePasswd(await readFile("/etc/passwd", "utf8"))));

  // While a service is down, a process of a project could take its port and receive what is meant
  // for it, passwords included. So the executor is paused, which stops Dev and starts nothing, and
  // what is left of the projects is stopped; it comes back once the service listens again.
  const guardOf = (name: string, port: number) => async () => {
    const executor = name === "executor" ? undefined : named("executor");
    // At once, the executor may take seconds to stop; then again, for what it started meanwhile.
    // A failure is said, and never keeps the executor from coming back.
    const sweep = () =>
      stopProjects().catch((error: Error) =>
        log(`the processes of the projects were not stopped: ${error.message}`),
      );
    await sweep();
    await executor?.pause(STOP_TIMEOUT_MS);
    await sweep();
    return async () => {
      try {
        await waitFor(name, () => listening(port), { timeoutMs: 60_000 });
      } catch (error) {
        log((error as Error).message);
      }
      executor?.resume();
    };
  };
  const supervised = new Map(
    services({ secrets, env: process.env, users }).map((service) => [
      service.name,
      new Supervised(service, log, TIMING, guardOf(service.name, PORT_OF[service.name]!)),
    ]),
  );
  const named = (name: string) => {
    const service = supervised.get(name);
    if (!service) throw new Error(`No service ${name}`);
    return service;
  };
  const postgres = named("postgres");
  const valkey = named("valkey");
  const executor = named("executor");
  const api = named("api");
  const caddy = named("caddy");

  let stopping = false;
  const stop = async (code: number) => {
    if (stopping) return;
    stopping = true;
    log("stopping");
    // Those that use the others first.
    await stopInOrder(
      [
        [caddy, api, executor],
        [valkey, postgres],
      ],
      STOP_TIMEOUT_MS,
    );
    log("stopped");
    process.exit(code);
  };
  process.on("SIGTERM", () => void stop(0));
  process.on("SIGINT", () => void stop(0));

  // The programs of Postgres, as its system user: the superuser, through the socket.
  const asPostgres = { cwd: PATHS.postgres, env: postgres.service.env, user: users.postgres };
  const socket = ["--host", PATHS.postgresSocket, "--username", "postgres"];
  const postgresReady = async () => (await run("pg_isready", socket, asPostgres)).code === 0;
  try {
    // Postgres: made the first time, then its access rules, its role and its database.
    if (!(await exists(`${PATHS.postgres}/PG_VERSION`))) {
      log("first start: making the database");
      await runOrFail(
        "initdb",
        ["-D", PATHS.postgres, "--username=postgres", "--encoding=UTF8", "--auth-local=peer"],
        asPostgres,
      );
    }
    await file(`${PATHS.postgres}/pg_hba.conf`, pgHba(), users.postgres);
    postgres.start();
    // A first start or a recovery may be long.
    await waitFor("Postgres", async () => !stopping && (await postgresReady()), {
      timeoutMs: 5 * 60_000,
    });
    await runOrFail("psql", ["--no-psqlrc", "--quiet", ...socket, "--dbname", "postgres"], {
      ...asPostgres,
      input: bootstrapSql(secrets),
    });

    // Valkey: its configuration and its users, then up before the API, which waits for it.
    const acl = (await exists(PATHS.valkeyAcl))
      ? await readFile(PATHS.valkeyAcl, "utf8")
      : undefined;
    await file(PATHS.valkeyConfig, valkeyConfig(), users.valkey);
    await file(
      PATHS.valkeyAcl,
      valkeyAcl(acl, {
        api: secrets.valkeyPassword,
        executor: secrets.executorValkeyPassword,
      }),
      users.valkey,
    );
    valkey.start();
    await waitFor("Valkey", async () => !stopping && (await listening(PORTS.valkey)), {
      timeoutMs: 5 * 60_000,
    });

    executor.start();
    api.start();
    caddy.start();
    log("started");
    // The API migrates before it answers: once it does, the data is of this image's version.
    void waitFor("the API", apiHealthy, { timeoutMs: 30 * 60_000, intervalMs: 1_000 })
      .then(() => writeStamp(PATHS.stamp, migration))
      .catch((error: Error) => log(`the version of the data was not noted: ${error.message}`));
  } catch (error) {
    if (stopping) return;
    log(`the start failed: ${(error as Error).message}`);
    await stop(1);
  }
}

main().catch((error: unknown) => {
  // A refusal of the guard is a sentence for whoever runs the container, not a stack.
  if (error instanceof GuardError) {
    log(`refusing to start: ${error.message}`);
    process.exit(1);
  }
  log(`the start failed: ${(error as Error).stack ?? String(error)}`);
  process.exit(1);
});
