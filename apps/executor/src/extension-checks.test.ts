import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MAX_PROBLEMS, checkFilesOf, runExtensionChecks } from "#src/extension-checks";

let work: string;
beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "checks-"));
});
afterEach(() => rm(work, { recursive: true, force: true }));

async function put(path: string, text: string) {
  await mkdir(dirname(join(work, path)), { recursive: true });
  await writeFile(join(work, path), text);
}

/** A lock that installs `slug` with these checks, as the tool writes it. */
const lockWith = (checks: Record<string, string[]>) =>
  JSON.stringify({
    version: 4,
    extensions: Object.fromEntries(
      Object.entries(checks).map(([slug, files]) => [
        slug,
        {
          id: slug,
          version: "1.0.0",
          settings: {},
          plan: "default",
          apps: [],
          source: { repository: "neithly-com/x", folder: slug, commit: "abc" },
          files: [],
          tables: [],
          env: [],
          routes: [],
          providers: [],
          nodes: [],
          overrides: {},
          checks: files.map((file) => ({ file })),
        },
      ]),
    ),
  });

const check = (body: string) =>
  `export default { kind: "check", name: "x", run: async (project) => { ${body} } };`;

describe("the checks an extension brings run in the executor, not in the tool (ADR 0092)", () => {
  it("finds the checks the lock names, by their path in the project", async () => {
    await put("neithly-studio.extensions.json", lockWith({ perms: ["src/a.check.ts"], other: [] }));
    expect(await checkFilesOf(work)).toEqual(["packages/perms/src/a.check.ts"]);
  });

  it("has no check without a lock", async () => {
    expect(await checkFilesOf(work)).toEqual([]);
  });

  it("gives a check a read-only view of the project and keeps the problems it returns", async () => {
    await put("neithly-studio.extensions.json", lockWith({ perms: ["src/a.check.ts"] }));
    await put("data/rules.json", '{"bad":true}');
    await put(
      "packages/perms/src/a.check.ts",
      check(`
        const text = await project.read("data/rules.json");
        const files = await project.list("data/");
        const none = await project.read("data/missing.json");
        return [{ file: "data/rules.json", path: "bad", message: text + files.join() + none }];`),
    );
    const { problems } = await runExtensionChecks(work, {});
    expect(problems).toEqual([
      { file: "data/rules.json", path: "bad", message: '{"bad":true}data/rules.jsonundefined' },
    ]);
  });

  it("refuses a read outside the project", async () => {
    await put("neithly-studio.extensions.json", lockWith({ perms: ["src/a.check.ts"] }));
    await put(
      "packages/perms/src/a.check.ts",
      check(`await project.read("../outside"); return [];`),
    );
    const { problems } = await runExtensionChecks(work, {});
    expect(problems).toHaveLength(1);
    expect(problems[0]!.file).toBe("packages/perms/src/a.check.ts");
    expect(problems[0]!.message).toContain("Outside the project");
  });

  it("makes a check that throws one problem of its file, and still runs the next", async () => {
    await put(
      "neithly-studio.extensions.json",
      lockWith({ a: ["src/x.check.ts"], b: ["src/y.check.ts"] }),
    );
    await put("packages/a/src/x.check.ts", check(`throw new Error("boom");`));
    await put("packages/b/src/y.check.ts", check(`return [{ file: "f", message: "m" }];`));
    const { problems } = await runExtensionChecks(work, {});
    expect(problems.map((problem) => problem.file)).toEqual(["packages/a/src/x.check.ts", "f"]);
    expect(problems[0]!.message).toContain("boom");
  });

  it("stops a check that takes too long, as one problem", async () => {
    await put("neithly-studio.extensions.json", lockWith({ a: ["src/x.check.ts"] }));
    await put(
      "packages/a/src/x.check.ts",
      check(`await new Promise(() => setInterval(() => {}, 1000)); return [];`),
    );
    const { problems } = await runExtensionChecks(work, { timeoutMs: 700 });
    expect(problems).toHaveLength(1);
    expect(problems[0]!.message).toContain("took longer than 700 ms");
  });

  it("refuses a file that is not a check, and an answer that is not a list", async () => {
    await put(
      "neithly-studio.extensions.json",
      lockWith({ a: ["src/x.check.ts", "src/y.check.ts"] }),
    );
    await put("packages/a/src/x.check.ts", "export default 1;");
    await put("packages/a/src/y.check.ts", check(`return "nope";`));
    const { problems } = await runExtensionChecks(work, {});
    expect(problems).toHaveLength(2);
    expect(problems[0]!.message).toContain("defineCheck");
    expect(problems[1]!.message).toContain("list");
  });

  it("is not fooled by what a check prints itself", async () => {
    await put("neithly-studio.extensions.json", lockWith({ a: ["src/x.check.ts"] }));
    await put(
      "packages/a/src/x.check.ts",
      check(`console.log("hello {not json"); return [{ file: "f", message: "m" }];`),
    );
    const { problems } = await runExtensionChecks(work, {});
    expect(problems).toEqual([{ file: "f", message: "m" }]);
  });

  it("keeps at most the bounded number of problems and says it cut", async () => {
    await put("neithly-studio.extensions.json", lockWith({ a: ["src/x.check.ts"] }));
    await put(
      "packages/a/src/x.check.ts",
      check(
        `return Array.from({ length: ${MAX_PROBLEMS + 50} }, (_, i) => ({ file: "f", message: "m" + i }));`,
      ),
    );
    const { problems, truncated } = await runExtensionChecks(work, {});
    expect(problems).toHaveLength(MAX_PROBLEMS);
    expect(truncated).toBe(true);
  });
});
