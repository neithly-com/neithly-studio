import { describe, expect, it } from "vitest";

import { LOCK_FILE, planRemove, readLock } from "./apply";
import { extensionSchema } from "./extension";
import { CLEAN, FILES, KEY, LIST, PROJECT, applied, install } from "./workflows.fixture";

// An extension with workflows (ADR 0097): how the engine of an application is given them.

it("is refused by an application that runs no workflow", () => {
  const extension = extensionSchema.parse({
    manifest: 2,
    kind: "module",
    id: "acme/stripe",
    name: "Stripe",
    version: "1.0.0",
    targets: ["nestjs", "vite"],
  });
  const apps = [{ folder: "api", kind: "vite" }];
  const { problems, changes } = install(FILES, PROJECT, { extension, apps });
  expect(problems).toEqual([
    "apps/api has no hook point for the event src/paid.event.ts",
    "apps/api has no hook point for the workflow src/thank.workflow.ts",
  ]);
  expect(changes).toEqual([]);
});

describe("an application that takes workflows", () => {
  it("gives each to the engine of the application, by the name of its file", () => {
    const { problems, after } = install(FILES);
    expect(problems).toEqual([]);
    const list = after[LIST]!;
    expect(list).toContain(`import acmeStripe1 from "@repo/${KEY}/src/thank.workflow";`);
    expect(list).toContain(
      `workflows: (own) => workflowsModule(own, { "thank": acmeStripe1 }, WORKFLOW_PARTS),`,
    );
    expect(list).toContain(`import { Workflow } from "#src/workflows/workflow.decorator";`);
    expect(list).toContain(`import { emit, sleep, step, stepInfo } from "@repo/workflow";`);
    expect(list.indexOf("const WORKFLOW_PARTS")).toBeLessThan(
      list.indexOf("export const EXTENSIONS"),
    );
  });

  it("imports only what runs a workflow when the extension has no event", () => {
    const { problems, after } = install({ "src/clean.workflow.ts": CLEAN });
    expect(problems).toEqual([]);
    expect(after[LIST]).toContain(`import { sleep, step, stepInfo } from "@repo/workflow";`);
    expect(after[LIST]).not.toMatch(/engineEvent|ENGINE_PARTS/);
  });

  it("writes them in a lock an older tool refuses", () => {
    const lock = readLock(install({ ...FILES, "src/clean.workflow.ts": CLEAN }).after[LOCK_FILE]);
    expect(lock.version).toBe(6);
    expect(lock.extensions[KEY]!.workflows).toEqual([
      { file: "src/clean.workflow.ts", label: "Clean up", scheduled: true },
      { file: "src/thank.workflow.ts", label: "Thank" },
    ]);
    const { after } = install({ "src/clean.workflow.ts": CLEAN });
    expect(readLock(after[LOCK_FILE]).version).toBe(6);
  });

  it("is refused when its file is too large to be read", () => {
    const large = { "src/clean.workflow.ts": CLEAN + " ".repeat(110_000) };
    const { problems } = install({ "src/clean.workflow.ts": CLEAN }, PROJECT, {
      extensionFile: (path) => large[path as keyof typeof large],
    });
    expect(problems).toContain(
      "src/clean.workflow.ts: it is larger than 100 KB, the most the file of a workflow may be",
    );
  });

  it("is refused by an application without the engine", () => {
    const { "apps/api/src/workflows/workflows.module.ts": _, ...bare } = PROJECT;
    expect(install({ "src/clean.workflow.ts": CLEAN }, bare).problems).toEqual([
      expect.stringMatching(/^apps\/api has no workflow engine, which .* its workflows/),
    ]);
  });

  it("is refused by an engine that knows no schedule, for one that starts at a time only", () => {
    const old = { ...PROJECT, "packages/workflow/src/registry.ts": `type: "cron"\n` };
    expect(install({ "src/clean.workflow.ts": CLEAN }, old).problems).toEqual([
      expect.stringMatching(
        /^The workflow engine of the project does not start a workflow at a time/,
      ), //
    ]);
    expect(install(FILES, old).problems).toEqual([]);
  });

  it("goes with the extension", () => {
    const { after } = install(FILES);
    const { changes, problems } = planRemove({
      slug: KEY,
      deleteTables: false,
      projectFile: (path) => after[path],
      sdkFiles: [],
    });
    expect(problems).toEqual([]);
    expect(applied(after, changes)[LIST]).not.toMatch(/workflow/i);
  });
});
