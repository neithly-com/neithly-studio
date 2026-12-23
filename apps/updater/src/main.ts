import { clearPartial, lacksRoom, saveBackup } from "#src/backups";
import { dockerOn } from "#src/docker";
import { updaterServer } from "#src/server";
import { stateIn } from "#src/state";
import { type Parts, recover, toolContainer, update } from "#src/update";

/**
 * The updater of the tool (ADR 0046): a container of its own, optional, that holds the Docker
 * socket so that the tool does not. Started by hand next to the tool (docs/user/installation.md).
 */

const secret = process.env.UPDATER_SECRET;
if (secret === undefined || secret.length < 16) {
  console.error("[updater] UPDATER_SECRET is missing or shorter than 16 characters");
  process.exit(1);
}

const docker = dockerOn(process.env.DOCKER_SOCKET ?? "/var/run/docker.sock");
const backups = process.env.BACKUPS_DIR ?? "/backups";
const keep = Number(process.env.KEEP_BACKUPS ?? 3);
const log = (message: string) => console.log(`[updater] ${message}`);

const parts = async (): Promise<Parts> => ({
  docker,
  settings: {
    container: await toolContainer(docker, process.env.TOOL_CONTAINER),
    data: "/data",
    // The tool migrates its database first, which may be long (its own start period).
    healthyWithinMs: 6 * 60_000,
    stableMs: 2 * 60_000,
    pollMs: 3000,
    stopSeconds: 60,
  },
  state: stateIn(backups),
  lacksRoom: () => lacksRoom(backups),
  backup: (tar, protect) =>
    saveBackup(backups, tar, new Date(), Number.isInteger(keep) ? keep : 3, protect),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: Date.now,
  log,
});

const finished = <Result extends { outcome: string; reason?: string }>(result: Result) => {
  log(`finished: ${result.outcome}${result.reason ? ` (${result.reason})` : ""}`);
  return result;
};

const server = updaterServer(secret, {
  run: async (report) => finished(await update(await parts(), report)),
  resume: async (report) => {
    await clearPartial(backups);
    // With no update cut, the tool is not even looked for.
    if ((await stateIn(backups).read()).replacing === undefined) return undefined;
    const result = await recover(await parts(), report);
    return result && finished(result);
  },
});

const port = Number(process.env.PORT ?? 3300);
server.listen(port, () => log(`listening on ${port}`));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
