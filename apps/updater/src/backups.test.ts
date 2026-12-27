import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { gunzipSync } from "node:zlib";

import { afterAll, afterEach, describe, expect, it } from "vitest";

import { backupName, clearPartial, lacksRoom, saveBackup } from "#src/backups";

/** A real tar: the backup reads the stream as one, to leave the packages out of it. */
const folder = mkdtempSync(join(tmpdir(), "backup-volume-"));
mkdirSync(join(folder, "p1/node_modules"), { recursive: true });
writeFileSync(join(folder, "p1/package.json"), "{}");
writeFileSync(join(folder, "p1/node_modules/left-out.js"), "left out");
const volume = () => execFileSync("tar", ["-c", "-C", folder, "p1"]);
afterAll(() => rmSync(folder, { recursive: true, force: true }));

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
    expect(backupName(new Date("2026-12-20T11:30:05Z"))).toBe("2026-12-20T11-30-05Z.tar.gz");
  });

  it("keeps the latest ones, and only those", async () => {
    const directory = await made();
    for (const day of ["18", "19", "20", "21"]) {
      await saveBackup(
        directory,
        Readable.from([volume()]),
        new Date(`2026-12-${day}T10:00:00Z`),
        3,
      );
    }

    expect(await readdir(directory)).toEqual([
      "2026-12-19T10-00-00Z.tar.gz",
      "2026-12-20T10-00-00Z.tar.gz",
      "2026-12-21T10-00-00Z.tar.gz",
    ]);
  });

  it("writes it compressed, and keeps the protected one beyond the latest", async () => {
    const directory = await made();
    await writeFile(join(directory, "2026-12-17T10-00-00Z.tar"), "from an older updater");
    for (const day of ["18", "19", "20"]) {
      await saveBackup(
        directory,
        Readable.from([volume()]),
        new Date(`2026-12-${day}T10:00:00Z`),
        1,
        "2026-12-18T10-00-00Z.tar.gz",
      );
    }

    expect(await readdir(directory)).toEqual([
      "2026-12-18T10-00-00Z.tar.gz",
      "2026-12-20T10-00-00Z.tar.gz",
    ]);
    const written = await readFile(join(directory, "2026-12-20T10-00-00Z.tar.gz"));
    const names = execFileSync("tar", ["-t"], { input: gunzipSync(written) }).toString();
    // The packages of the projects stay out of it.
    expect(names).toContain("p1/package.json");
    expect(names).not.toContain("node_modules");
  });

  it("removes what a cut backup left, and nothing else", async () => {
    const directory = await made();
    await writeFile(join(directory, "2026-12-19T10-00-00Z.tar.gz"), "whole");
    await writeFile(join(directory, "2026-12-20T10-00-00Z.tar.gz.part"), "half");

    await clearPartial(directory);

    expect(await readdir(directory)).toEqual(["2026-12-19T10-00-00Z.tar.gz"]);
  });

  it("says a backup as large as the last one would not fit", async () => {
    const directory = await made();
    expect(await lacksRoom(directory, async () => 0)).toBeUndefined();
    await writeFile(join(directory, "2026-12-19T10-00-00Z.tar.gz"), "x".repeat(1000));

    expect(await lacksRoom(directory, async () => 1000)).toMatch(/Not enough room/);
    expect(await lacksRoom(directory, async () => 1100)).toBeUndefined();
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
