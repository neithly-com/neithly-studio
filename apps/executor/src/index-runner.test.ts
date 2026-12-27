import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { runApart } from "#src/apart";
import { runIndex } from "#src/index-runner";

const fixture = (name: string) => ({
  path: join(import.meta.dirname, "apart-fixtures", `${name}.ts`),
  bundled: true,
});
const files = [{ path: "a.workflow.ts", text: "a" }];

describe("the process apart of the index", () => {
  it("gives what the process made, from the files it was sent", async () => {
    const index = await runIndex(files, 10_000, fixture("answers"));
    expect(index).toMatchObject({ elements: [], problems: [], seen: 1 });
  });

  it("gives nothing when it takes longer than the time it has, and ends the process", async () => {
    const started = Date.now();
    expect(await runIndex(files, 300, fixture("never-answers"))).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("says why it could not, and when it left with no answer", async () => {
    await expect(runIndex(files, 10_000, fixture("fails"))).rejects.toThrow("cannot index");
    await expect(runApart(fixture("dies").path, files, 10_000)).rejects.toThrow(
      /ended without an answer/,
    );
  });

  it("indexes in its own process when it is not bundled, as the tests and nest start do", async () => {
    const index = await runIndex(files, 10_000, { path: "unused", bundled: false });
    expect(index?.problems).toEqual(expect.any(Array));
  });
});
