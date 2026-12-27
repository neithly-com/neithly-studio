import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { checkExtensionFully, problemsOf } from "#src/check-extension";
import { devAssets } from "#src/dev-assets";
import type { Command } from "#src/dev-process";
import { initExtension } from "#src/init";

const folders: string[] = [];
afterEach(async () => {
  await Promise.all(
    folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
  );
});

async function extension() {
  const parent = await mkdtemp(join(tmpdir(), "check-"));
  folders.push(parent);
  const folder = join(parent, "my-extension");
  await initExtension(folder, "ada/my-extension", "nodes");
  return folder;
}

/** Answers what `turbo` and `test` are told to say; everything else (install, bootstrap) passes. */
function run(folder: string, answers: { turbo?: string; test?: string } = {}, level?: "files") {
  const commands: string[] = [];
  const out: string[] = [];
  const command: Command = async (program, args) => {
    const line = `${program} ${args.join(" ")}`;
    commands.push(line);
    const failure = line.includes("turbo")
      ? answers.turbo
      : line.includes("run test")
        ? answers.test
        : undefined;
    return failure === undefined ? { ok: true, output: "" } : { ok: false, output: failure };
  };
  const done = checkExtensionFully({
    folder,
    with: [],
    settings: [],
    assets: devAssets(),
    command,
    out: (text) => out.push(text),
    err: () => {},
    level,
  });
  return { done, commands, out };
}

describe("extension check, in three levels", () => {
  it("says each level by its name, and passes when all do", async () => {
    const folder = await extension();
    const { done, out, commands } = run(folder);
    expect(await done).toBe(0);
    expect(out.join("")).toBe(
      "✓ Level 1, the files: passes\n✓ Level 2, the build in a witness project: passes\n✓ Level 3, the tests: passes\n",
    );
    expect(commands.some((line) => line.includes("turbo run lint typecheck build"))).toBe(true);
    expect(commands.at(-1)).toBe("pnpm run test");
  });

  it("names the file and the line of a build that fails, and does not run the tests", async () => {
    const folder = await extension();
    const { done, out, commands } = run(folder, {
      turbo:
        "packages/ada--my-extension/src/count-words.node.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.\n",
    });
    expect(await done).toBe(1);
    const text = out.join("");
    expect(text).toContain("✗ Level 2, the build in a witness project: fails");
    expect(text).toContain("✗ src/count-words.node.ts:12 error TS2322");
    expect(text).toContain("Fix that line, then check again.");
    expect(text).toContain("Level 3, the tests: not run");
    expect(commands.at(-1)).not.toBe("pnpm run test");
  });

  it("stops at the files when they fail, without making a project", async () => {
    const folder = await extension();
    await writeFile(join(folder, "extension.json"), JSON.stringify({ id: "ada/my-extension" }));
    const { done, out, commands } = run(folder);
    expect(await done).toBe(1);
    expect(out.join("")).toContain("✗ Level 1, the files: fails");
    expect(out.join("")).toContain("Level 2, the build in a witness project: not run");
    expect(commands).toEqual([]);
  });

  it("says when there are no tests to run", async () => {
    const folder = await extension();
    await writeFile(join(folder, "package.json"), JSON.stringify({ name: "x" }));
    const { done, out } = run(folder);
    expect(await done).toBe(0);
    expect(out.join("")).toContain("Level 3, the tests: no test script in package.json");
  });

  it("runs only the level it is asked", async () => {
    const folder = await extension();
    const { done, out, commands } = run(folder, {}, "files");
    expect(await done).toBe(0);
    expect(out).toEqual(["✓ Level 1, the files: passes\n"]);
    expect(commands).toEqual([]);
  });
});

describe("where the witness project is made", () => {
  it("is outside the folder of the extension, so that no .gitignore of it hides the files from lint", async () => {
    const parent = await mkdtemp(join(tmpdir(), "check-"));
    folders.push(parent);
    const folder = join(parent, "my-extension");
    await initExtension(folder, "ada/my-extension", "sign-in");
    const cwds: string[] = [];
    const turbo: string[] = [];
    const command: Command = async (program, args, cwd) => {
      cwds.push(cwd);
      if (args[0] === "turbo") turbo.push(`${program} ${args.join(" ")}`);
      return { ok: true, output: "" };
    };
    await checkExtensionFully({
      folder,
      with: [],
      settings: [],
      assets: devAssets(),
      command,
      out: () => {},
      err: () => {},
      level: "build",
    });
    expect(cwds.length).toBeGreaterThan(0);
    // Only the extension and the application that uses it are checked, not the starter around them.
    expect(turbo).toHaveLength(1);
    expect(turbo[0]).toContain("--filter=api");
    expect(turbo[0]).toContain("--filter=./packages/ada--my-extension");
    expect(cwds.filter((cwd) => cwd.startsWith(folder) && cwd.includes(".neithly-studio"))).toEqual(
      [],
    );
  }, 30_000); // The whole starter is written: slower than 5 s on a shared runner.
});

describe("the build of an extension with tables", () => {
  it("makes and applies their migration on a database it stops after", async () => {
    const parent = await mkdtemp(join(tmpdir(), "check-"));
    folders.push(parent);
    const folder = join(parent, "my-extension");
    await initExtension(folder, "ada/my-extension", "sign-in");
    let stopped = 0;
    const commands: string[] = [];
    const out: string[] = [];
    const command: Command = async (program, args) => {
      commands.push(`${program} ${args.join(" ")}`);
      return { ok: true, output: "" };
    };
    const done = await checkExtensionFully({
      folder,
      with: [],
      settings: [],
      assets: devAssets(),
      command,
      out: (text) => out.push(text),
      err: () => {},
      level: "build",
      database: async () => ({
        port: 1,
        url: () => "postgres://x",
        stop: async () => void (stopped += 1),
      }),
    });
    expect(done).toBe(0);
    expect(commands.some((line) => line.includes("db:generate --name check"))).toBe(true);
    expect(commands.some((line) => line.endsWith("db:migrate"))).toBe(true);
    expect(stopped).toBe(1);
  });
});

describe("what a failed command says", () => {
  it("reads the lines of tsc and of oxlint, and each file once", () => {
    const output = [
      "packages/ada--x/src/a.ts(3,1): error TS1: bad",
      "packages/ada--x/src/a.ts(3,1): error TS1: bad",
      "packages/ada--x/src/b.ts:9:2: error lint: unused",
    ].join("\n");
    expect(problemsOf(output, "The build")).toEqual([
      "src/a.ts:3 error TS1: bad. Fix that line, then check again.",
      "src/b.ts:9 error lint: unused. Fix that line, then check again.",
    ]);
  });

  it("reads what turbo prints: the package and the task before a path of the package", () => {
    const output = [
      "@repo/ada--x:typecheck: src/a.ts(3,1): error TS1: bad",
      "ada--x:lint: src/b.ts:9:2: error lint: unused",
      "@repo/api:typecheck: src/app.ts(1,1): error TS2: not ours",
    ].join("\n");
    expect(problemsOf(output, "The build")).toEqual([
      "src/a.ts:3 error TS1: bad. Fix that line, then check again.",
      "src/b.ts:9 error lint: unused. Fix that line, then check again.",
    ]);
  });

  it("gives the end of the output when no file is named", () => {
    expect(problemsOf("one\n\ntwo\n", "The tests")).toEqual([
      "The tests failed and names no file of the extension: one | two",
    ]);
  });
});
