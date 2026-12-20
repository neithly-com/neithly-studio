import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

import { afterEach, describe, expect, it } from "vitest";

import { backupName, saveBackup } from "#src/backups";

const directories: string[] = [];
const made = async () => {
  const directory = await mkdtemp(join(tmpdir(), "backups-"));
  directories.push(directory);
  return directory;
};

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true })));
});

describe("the backups", () => {
  it("names a backup by its date, so that the names sort by date", () => {
    expect(backupName(new Date("2026-12-20T11:30:05Z"))).toBe("2026-12-20T11-30-05Z.tar");
  });

  it("keeps the latest ones, and only those", async () => {
    const directory = await made();
    for (const day of ["18", "19", "20", "21"]) {
      await saveBackup(directory, Readable.from(["tar"]), new Date(`2026-12-${day}T10:00:00Z`), 3);
    }

    expect(await readdir(directory)).toEqual([
      "2026-12-19T10-00-00Z.tar",
      "2026-12-20T10-00-00Z.tar",
      "2026-12-21T10-00-00Z.tar",
    ]);
  });

  it("leaves nothing of a backup that stopped halfway, and none of the others is lost", async () => {
    const directory = await made();
    await writeFile(join(directory, "2026-12-19T10-00-00Z.tar"), "whole");
    const broken = Readable.from(
      (async function* () {
        yield "half";
        throw new Error("connection lost");
      })(),
    );

    await expect(
      saveBackup(directory, broken, new Date("2026-12-20T10:00:00Z"), 3),
    ).rejects.toThrow("connection lost");

    expect(await readdir(directory)).toEqual(["2026-12-19T10-00-00Z.tar"]);
  });
});
