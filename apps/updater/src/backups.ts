import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/** `2026-12-20T11-30-00Z.tar`: sorted by name, they sort by date. */
const BACKUP = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z\.tar$/;

export const backupName = (date: Date) =>
  `${date.toISOString().slice(0, 19).replaceAll(":", "-")}Z.tar`;

/**
 * Writes `tar` as a backup of `directory`, then keeps only the `keep` latest. It is written under
 * another name and moved when whole: a backup that stopped halfway is never counted as one.
 */
export async function saveBackup(directory: string, tar: Readable, now: Date, keep: number) {
  await mkdir(directory, { recursive: true });
  const name = backupName(now);
  const partial = join(directory, `${name}.part`);
  try {
    await pipeline(tar, createWriteStream(partial, { mode: 0o600 }));
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  await rename(partial, join(directory, name));
  await prune(directory, keep);
  return name;
}

/** Removes the oldest backups beyond `keep`; leftovers of a stopped one go too. */
export async function prune(directory: string, keep: number) {
  const files = await readdir(directory);
  await Promise.all(
    files.filter((file) => file.endsWith(".part")).map((file) => rm(join(directory, file))),
  );
  const backups = files.filter((file) => BACKUP.test(file)).toSorted();
  await Promise.all(
    backups.slice(0, Math.max(0, backups.length - keep)).map((file) => rm(join(directory, file))),
  );
}
