import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, onTestFinished } from "vitest";

import { run } from "#src/main";

describe("extension init", () => {
  it.each(["screens", "nodes", "sign-in"])(
    "gives the model %s drizzle-orm, which an author needs the day they add a table",
    async (model) => {
      const root = await mkdtemp(join(tmpdir(), "neithly-studio-init-"));
      onTestFinished(() => rm(root, { recursive: true, force: true }));
      const folder = join(root, "ext");
      const io = { out: () => undefined, err: () => undefined };
      expect(
        await run(["extension", "init", folder, "--id", "bob/ext", "--model", model], {}, io),
      ).toBe(0);

      const manifest = JSON.parse(await readFile(join(folder, "package.json"), "utf8"));
      expect(manifest.devDependencies["drizzle-orm"]).toMatch(/^\^?\d/);
    },
  );
});
