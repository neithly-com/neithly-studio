import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readCode } from "#src/code";
import { CONFIG_FILE, keyOf, OLD_CONFIG_FILE, readConfig } from "#src/config";

const config = (address: string) =>
  JSON.stringify({ environments: { staging: { applications: { api: address } } } });

describe("a project made before the rename to Neithly Studio", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "rename-"));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("is read from its old config file, the new one first", async () => {
    await writeFile(join(root, OLD_CONFIG_FILE), config("https://old.example.com"));
    expect((await readConfig(root)).environments.staging?.applications.api).toBe(
      "https://old.example.com",
    );
    await writeFile(join(root, CONFIG_FILE), config("https://new.example.com"));
    expect((await readConfig(root)).environments.staging?.applications.api).toBe(
      "https://new.example.com",
    );
  });

  it("gives its lock of the modules from the old file", async () => {
    const OLD_lockFile = "nocode.extensions.json";
    await writeFile(join(root, OLD_lockFile), "{}");
    expect((await readCode(root)).lock).toBe("{}");
  });

  it("still gives the key of an environment by its old variable", () => {
    const OLD_variable = "NOCODE_KEY_STAGING";
    expect(keyOf({ [OLD_variable]: "old" }, "staging")).toBe("old");
    expect(keyOf({ [OLD_variable]: "old", NEITHLY_STUDIO_KEY_STAGING: "new" }, "staging")).toBe(
      "new",
    );
  });
});
