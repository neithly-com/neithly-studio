import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { stateIn } from "#src/state";

describe("what an update leaves on the disk", () => {
  it("is nothing at first, then what was written, read by an updater started again", async () => {
    const directory = await mkdtemp(join(tmpdir(), "state-"));
    onTestFinished(() => rm(directory, { recursive: true }));
    const folder = join(directory, "backups");

    expect(await stateIn(folder).read()).toEqual({});
    await stateIn(folder).write({ replacing: "abc", keep: "one.tar.gz" });

    expect(await stateIn(folder).read()).toEqual({ replacing: "abc", keep: "one.tar.gz" });
  });
});
