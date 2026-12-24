import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";

import { withoutCaches } from "#src/tar-filter";

/** `2026-12-20T11-30-00Z.tar.gz`: sorted by name, they sort by date. `.tar`: an older updater's. */
const BACKUP = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.tar(\.gz)?$/;

export const backupName = (date: Date) =>
  `${date.toISOString().slice(0, 19).replaceAll(":", "-")}Z.tar.gz`;

/**
 * Writes `tar` compressed as a backup of `directory` (without the packages of the projects, which
 * a reinstall rebuilds: `withoutCaches`), then keeps only the `keep` latest and
 * `protect`. It is written under another name and moved when whole: a backup that stopped halfway
 * is never counted as one.
 */
export async function saveBackup(
  directory: string,
  tar: Readable,
  now: Date,
  keep: number,
  protect?: string,
) {
  await mkdir(directory, { recursive: true });
  const name = backupName(now);
  const partial = join(directory, `${name}.part`);
  try {
    // The fastest level: the tool is stopped meanwhile.
    await pipeline(
      Readable.from(withoutCaches(tar)),
      createGzip({ level: 1 }),
      createWriteStream(partial, { mode: 0o600 }),
    );
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  await rename(partial, join(directory, name));
  await prune(directory, keep, protect);
  return name;
}

/** Removes what a backup that was cut left: as large as the volume, and of no use. */
export async function clearPartial(directory: string) {
  await mkdir(directory, { recursive: true });
  const files = await readdir(directory);
  await Promise.all(
    files.filter((file) => file.endsWith(".part")).map((file) => rm(join(directory, file))),
  );
}

/** Removes the oldest backups beyond `keep`, but `protect`; leftovers of a stopped one go too. */
export async function prune(directory: string, keep: number, protect?: string) {
  await clearPartial(directory);
  const files = await readdir(directory);
  const backups = files.filter((file) => BACKUP.test(file)).toSorted();
  await Promise.all(
    backups
      .slice(0, Math.max(0, backups.length - keep))
      .filter((file) => file !== protect)
      .map((file) => rm(join(directory, file))),
  );
}

/** The free bytes of the disk of a folder. */
async function freeOn(directory: string) {
  const { bavail, bsize } = await statfs(directory);
  return bavail * bsize;
}

/**
 * Why a backup as large as the last one, and a tenth more, would not fit; nothing when it does, or
 * when there is none to measure by (an uncompressed one says nothing of the next).
 */
export async function lacksRoom(directory: string, free: typeof freeOn = freeOn) {
  await mkdir(directory, { recursive: true });
  const last = (await readdir(directory))
    .filter((file) => BACKUP.test(file) && file.endsWith(".gz"))
    .toSorted()
    .at(-1);
  if (last === undefined) return undefined;
  const needed = Math.ceil((await stat(join(directory, last))).size * 1.1);
  const there = await free(directory);
  const megabytes = (bytes: number) => `${Math.ceil(bytes / 1_000_000)} MB`;
  return there >= needed
    ? undefined
    : `Not enough room for the backup: about ${megabytes(needed)} needed, ${megabytes(there)} free`;
}
