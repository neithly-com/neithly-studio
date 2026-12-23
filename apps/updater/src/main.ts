import { saveBackup } from "#src/backups";
import { dockerOn } from "#src/docker";
import { updaterServer } from "#src/server";
import { toolContainer, update } from "#src/update";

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

const server = updaterServer(secret, {
  run: async (report) => {
    const { backup, ...result } = await update(
      {
        docker,
        settings: {
          container: await toolContainer(docker, process.env.TOOL_CONTAINER),
          data: "/data",
          // The tool migrates its database first, which may be long (its own start period).
          healthyWithinMs: 6 * 60_000,
          pollMs: 3000,
          stopSeconds: 60,
        },
        backup: (tar) => saveBackup(backups, tar, new Date(), Number.isInteger(keep) ? keep : 3),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        now: Date.now,
        log,
      },
      report,
    );
    log(`finished: ${result.outcome}${result.reason ? ` (${result.reason})` : ""}`);
    return { ...result, ...(backup === undefined ? {} : { backup }) };
  },
});

const port = Number(process.env.PORT ?? 3300);
server.listen(port, () => log(`listening on ${port}`));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
