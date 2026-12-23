import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  checkDataNotNewer,
  dataStorage,
  GuardError,
  imageMigration,
  newestMigration,
  storageWarning,
  takeVolumeLock,
  writeStamp,
} from "#src/guard";

const OLD = "20261108165543_workflow-engine";
const NEW = "20261215102231_swift_mesmero";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "guard-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("newestMigration", () => {
  it("picks the highest number, whatever the order, and ignores the other names", () => {
    expect(newestMigration([NEW, OLD, "README.md", "meta"])).toBe(NEW);
    expect(newestMigration(["README.md"])).toBeUndefined();
  });

  it("reads a folder, or says there is none", async () => {
    await mkdir(join(dir, "migrations", OLD), { recursive: true });
    await mkdir(join(dir, "migrations", NEW));
    expect(await imageMigration(join(dir, "migrations"))).toBe(NEW);
    expect(await imageMigration(join(dir, "absent"))).toBeUndefined();
  });
});

describe("the version of the data", () => {
  it("lets a first start and data from before the check through", async () => {
    await expect(checkDataNotNewer(join(dir, "stamp.json"), OLD)).resolves.toBeUndefined();
  });

  it("refuses data newer than the image, without changing the stamp", async () => {
    const stamp = join(dir, "stamp.json");
    await writeStamp(stamp, NEW);
    const before = await readFile(stamp, "utf8");
    await expect(checkDataNotNewer(stamp, OLD)).rejects.toThrow(
      /newer version.*Nothing was changed/s,
    );
    expect(await readFile(stamp, "utf8")).toBe(before);
  });

  it("lets the same or a newer image through, and never writes an older stamp", async () => {
    const stamp = join(dir, "stamp.json");
    await writeStamp(stamp, OLD);
    await checkDataNotNewer(stamp, OLD);
    await checkDataNotNewer(stamp, NEW);
    await writeStamp(stamp, NEW);
    await writeStamp(stamp, OLD);
    expect(JSON.parse(await readFile(stamp, "utf8"))).toEqual({ migration: NEW });
  });

  it("does not check, nor write, when the image carries no migration", async () => {
    const stamp = join(dir, "stamp.json");
    await writeStamp(stamp, undefined);
    await checkDataNotNewer(stamp, undefined);
    await expect(readFile(stamp)).rejects.toThrow(/ENOENT/);
  });

  it("stops on a damaged stamp rather than guess", async () => {
    const stamp = join(dir, "stamp.json");
    await writeFile(stamp, "{nope");
    await expect(checkDataNotNewer(stamp, NEW)).rejects.toBeInstanceOf(GuardError);
  });
});

describe("the lock of the volume", () => {
  it("lets a second holder fail at once, and the next start work once the first is gone", async () => {
    const path = join(dir, "lock");
    const first = await takeVolumeLock(path);
    await expect(takeVolumeLock(path)).rejects.toThrow(/Another container already uses/);
    first.release();
    // The holder ends with its input: the lock is free again, no file to clean up.
    let again: Awaited<ReturnType<typeof takeVolumeLock>> | undefined;
    for (let attempt = 0; attempt < 50 && !again; attempt++) {
      again = await takeVolumeLock(path).catch(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return undefined;
      });
    }
    expect(again).toBeDefined();
    again?.release();
  });

  it("is not held by the file left behind", async () => {
    const path = join(dir, "lock");
    await writeFile(path, "left by a container killed without a word");
    const held = await takeVolumeLock(path);
    expect(held.release).toBeTypeOf("function");
    held.release();
  });
});

describe("where /data lives", () => {
  const line = (root: string, mount = "/data") =>
    `912 880 8:1 ${root} ${mount} rw,relatime - ext4 /dev/sda1 rw`;
  const id = "a".repeat(64);

  it("tells a named volume, a bind mount, an unnamed volume and none", () => {
    expect(dataStorage(line("/var/lib/docker/volumes/nocode-data/_data"))).toBe("named");
    expect(dataStorage(line("/home/me/nocode"))).toBe("bind");
    expect(dataStorage(line(`/var/lib/docker/volumes/${id}/_data`))).toBe("anonymous");
    expect(dataStorage(line("/", "/other"))).toBe("none");
    expect(dataStorage("")).toBe("none");
    expect(dataStorage("912 880 0:50 / /data rw,relatime - tmpfs tmpfs rw")).toBe("none");
  });

  it("warns for the last two only, and says what to do", () => {
    expect(storageWarning("named")).toBeUndefined();
    expect(storageWarning("bind")).toBeUndefined();
    expect(storageWarning("anonymous")).toMatch(/-v neithly-studio-data:\/data/);
    expect(storageWarning("none")).toMatch(/not a volume/);
  });
});
