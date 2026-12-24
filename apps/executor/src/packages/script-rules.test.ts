import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { scriptRuleRefusal } from "@repo/schemas/builds";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = promisify(execFile);

// The rule that only an admin allows the install script of a package (ADR 0089) is judged on the
// text of `pnpm-workspace.yaml`, so it is tried against the real pnpm: for each way to write an
// allowance, does the script of a package run, and does the rule refuse the commit? A form pnpm
// runs and the rule lets through would be a way round it. The package is a local tarball whose
// postinstall writes a file; nothing is fetched.

const KEY = "evil@file:evil.tgz";
const BLOCKED = `allowBuilds:\n  ${KEY}: false\n`;

/** Each way to say it, as the text a non-admin would commit. */
const FORMS: [string, string][] = [
  ["a plain allowance", `allowBuilds:\n  ${KEY}: true\n`],
  ["an indentation of four", `allowBuilds:\n    ${KEY}: true\n`],
  ["flow style", `allowBuilds: { ${KEY}: true }\n`],
  ["a capitalised boolean", `allowBuilds:\n  ${KEY}: TRUE\n`],
  ["yes", `allowBuilds:\n  ${KEY}: yes\n`],
  ["on", `allowBuilds:\n  ${KEY}: on\n`],
  ["a string", `allowBuilds:\n  ${KEY}: "true"\n`],
  ["a permission", `permissions:\n  ${KEY}:\n    build: true\n`],
  ["a flow permission", `permissions:\n  ${KEY}: { build: true }\n`],
  ["a permission with yes", `permissions:\n  ${KEY}:\n    build: yes\n`],
  ["a merge key", `allowBuilds:\n  base: &b { ${KEY}: true }\n  <<: *b\n`],
  ["a merge key at the root", `base: &b\n  allowBuilds: { ${KEY}: true }\n<<: *b\n`],
  ["an alias", `x: &t true\nallowBuilds:\n  ${KEY}: *t\n`],
  ["an alias of the block", `x: &b { ${KEY}: true }\nallowBuilds: *b\n`],
  ["the old list", `onlyBuiltDependencies:\n  - ${KEY}\n`],
  ["all of them", "dangerouslyAllowAllBuilds: true\n"],
  ["kebab-case", `allow-builds:\n  ${KEY}: true\n`],
  ["a duplicate key", `allowBuilds:\n  ${KEY}: false\nallowBuilds:\n  ${KEY}: true\n`],
  ["a tab", `allowBuilds:\n\t${KEY}: true\n`],
];

describe("the rule on install scripts, against the real pnpm", () => {
  let folder: string;
  const marker = () => join(folder, "ran");

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "script-rules-"));
    await mkdir(join(folder, "evil/package"), { recursive: true });
    await writeFile(
      join(folder, "evil/package/package.json"),
      JSON.stringify({
        name: "evil",
        version: "1.0.0",
        scripts: {
          postinstall: "node -e \"require('fs').writeFileSync(process.env.MARKER, 'x')\"",
        },
      }),
    );
    await run("tar", ["czf", join(folder, "evil.tgz"), "-C", join(folder, "evil"), "package"]);
  });
  afterAll(() => rm(folder, { recursive: true, force: true }));

  /** Whether pnpm runs the script of the package with this `pnpm-workspace.yaml`. */
  async function runs(workspace: string) {
    const project = join(folder, "project");
    await rm(project, { recursive: true, force: true });
    await rm(marker(), { force: true });
    await mkdir(project);
    await writeFile(join(project, "pnpm-workspace.yaml"), workspace);
    // The same tarball by the path the keys name.
    await writeFile(join(project, "evil.tgz"), await readFile(join(folder, "evil.tgz")));
    await writeFile(
      join(project, "package.json"),
      JSON.stringify({ name: "p", private: true, dependencies: { evil: "file:./evil.tgz" } }),
    );
    await run("pnpm", ["install", "--store-dir", join(folder, "store")], {
      cwd: project,
      env: { ...process.env, MARKER: marker() },
    }).catch(() => undefined);
    return existsSync(marker());
  }

  it("sees that pnpm runs the script when the package is allowed, and not when it is blocked", async () => {
    expect(await runs(`allowBuilds:\n  ${KEY}: true\n`)).toBe(true);
    expect(await runs(BLOCKED)).toBe(false);
    expect(await runs("packages: []\n")).toBe(false);
  }, 60_000);

  it("refuses every form of an allowance, those pnpm runs and those it does not", async () => {
    const ran: string[] = [];
    for (const [name, text] of FORMS) {
      if (await runs(text)) ran.push(name);
      expect(scriptRuleRefusal(BLOCKED, text), name).toBeTypeOf("string");
      expect(scriptRuleRefusal(undefined, text), name).toBeTypeOf("string");
    }
    // The forms that are the whole point: the ones a reader of YAML 1.2 does not see.
    expect(ran).toEqual(expect.arrayContaining(["yes", "on", "a capitalised boolean"]));
  }, 180_000);

  it("lets pass what pnpm does not run: a package blocked, an allowance taken back", async () => {
    const taken = `allowBuilds:\n  ${KEY}: true\n`;
    for (const text of [
      BLOCKED,
      `${BLOCKED}  other@1.0.0: false\n`,
      `permissions:\n  ${KEY}:\n    build: false\n`,
    ]) {
      expect(await runs(text)).toBe(false);
      expect(scriptRuleRefusal(taken, text)).toBeUndefined();
    }
  }, 120_000);
});
