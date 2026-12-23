import { spawn } from "node:child_process";
import { readdir, readFile, rename, writeFile } from "node:fs/promises";

/**
 * What keeps a start from harming the volume: no second container on it, no data newer than the
 * image, and a warning when the volume would not outlive the container.
 */

export class GuardError extends Error {}

/** The number a migration folder starts with (`20261215102231_name`), or undefined. */
export function migrationNumber(name: string) {
  const match = /^(\d{14})_/.exec(name);
  return match ? BigInt(match[1] as string) : undefined;
}

/** The newest migration among the names of a folder, as its name. */
export function newestMigration(names: string[]) {
  let newest: string | undefined;
  for (const name of names) {
    const number = migrationNumber(name);
    if (number === undefined) continue;
    if (newest === undefined || number > (migrationNumber(newest) as bigint)) newest = name;
  }
  return newest;
}

/** The newest migration the image carries, or undefined when it carries none (not an image). */
export async function imageMigration(folder: string) {
  try {
    return newestMigration(await readdir(folder));
  } catch {
    return undefined;
  }
}

/** The file of the volume that says up to which migration its data went. */
type Stamp = { migration: string };

async function readStamp(path: string): Promise<Stamp | undefined> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new GuardError(`${path} cannot be read: ${(error as Error).message}`);
  }
  try {
    const parsed = JSON.parse(text) as Partial<Stamp>;
    if (typeof parsed.migration === "string" && migrationNumber(parsed.migration) !== undefined) {
      return { migration: parsed.migration };
    }
  } catch {
    // Falls through: said below.
  }
  // Not guessed at: ignoring it could open data of a newer version.
  throw new GuardError(
    `${path} is damaged. Restore it from a backup, or delete it if you are sure the data is not newer than this version.`,
  );
}

/**
 * Refuses data newer than the image, before anything is changed. An older image than the one
 * that last started on this volume would otherwise open a database it does not know.
 * Volumes with no stamp (a first start, or data of an image before this check) pass.
 */
export async function checkDataNotNewer(stampPath: string, image: string | undefined) {
  if (image === undefined) return;
  const stamp = await readStamp(stampPath);
  if (stamp === undefined) return;
  if ((migrationNumber(stamp.migration) as bigint) > (migrationNumber(image) as bigint)) {
    throw new GuardError(
      `The data in /data comes from a newer version of the tool (migration ${stamp.migration}, ` +
        `this image stops at ${image}). Nothing was changed. Start the newer image on this ` +
        `volume, or restore a backup made before the update.`,
    );
  }
}

/** Notes that the data went up to this migration; never goes back. Written aside, then put in place. */
export async function writeStamp(stampPath: string, image: string | undefined) {
  if (image === undefined) return;
  const current = await readStamp(stampPath);
  if (
    current &&
    (migrationNumber(current.migration) as bigint) >= (migrationNumber(image) as bigint)
  )
    return;
  const next = `${stampPath}.next`;
  await writeFile(next, `${JSON.stringify({ migration: image }, null, 2)}\n`, { mode: 0o644 });
  await rename(next, stampPath);
}

/**
 * Takes the lock of the volume, or fails when another container holds it. `flock` of the kernel:
 * it ends with the process that holds it, so a container killed without a word leaves nothing
 * that blocks the next start. The holder is a child of this process, which keeps the lock until
 * its standard input closes, that is until this process ends, whatever the way.
 */
export function takeVolumeLock(path: string): Promise<{ release: () => void }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "flock",
      [
        "--nonblock",
        "--conflict-exit-code",
        "99",
        path,
        "sh",
        "-c",
        "echo locked; exec cat >/dev/null",
      ],
      { stdio: ["pipe", "pipe", "inherit"] },
    );
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      if (settled || !chunk.includes("locked")) return;
      settled = true;
      // The lock must not keep this process alive, nor outlive it.
      child.unref();
      child.stdout.destroy();
      child.stdin.on("error", () => {});
      resolve({ release: () => child.stdin.end() });
    });
    child.once("error", (error) => fail(new GuardError(`flock cannot run: ${error.message}`)));
    child.once("close", (code) => {
      if (code === 99) {
        fail(
          new GuardError(
            "Another container already uses this volume (/data). Two cannot share it: " +
              "they would corrupt the database. Nothing was changed. Stop the other one first.",
          ),
        );
      } else {
        fail(new GuardError(`The lock of the volume cannot be taken (flock ended with ${code}).`));
      }
    });
  });
}

export type Storage = "named" | "bind" | "anonymous" | "none";

/**
 * How `/data` is kept, from `/proc/self/mountinfo`: a volume Docker made without a name (the
 * `docker run` had no `-v`) is lost with the container as soon as it is removed with `-v` or `--rm`
 * and is hard to find otherwise; no mount at all, it is the container's own layer.
 */
export function dataStorage(mountinfo: string, path = "/data"): Storage {
  for (const line of mountinfo.split("\n")) {
    const fields = line.split(" ");
    // id parent major:minor root mountpoint options ...
    if (fields[4] !== path) continue;
    const root = fields[3] ?? "";
    // Memory: gone at the next start, as if there were no volume.
    if (line.includes(" - tmpfs ")) return "none";
    if (/\/volumes\/[0-9a-f]{64}\/_data$/.test(root)) return "anonymous";
    if (/\/volumes\/[^/]+\/_data$/.test(root)) return "named";
    return "bind";
  }
  return "none";
}

export function storageWarning(storage: Storage) {
  if (storage === "named" || storage === "bind") return undefined;
  return (
    (storage === "none"
      ? "/data is not a volume: everything (projects, database, secrets) is lost when the container is removed."
      : "/data is a volume with no name (the `docker run` has no `-v neithly-studio-data:/data`): it is easily lost, and removed with the container by `docker rm -v` or `--rm`.") +
    " Start the tool with `-v neithly-studio-data:/data`."
  );
}
