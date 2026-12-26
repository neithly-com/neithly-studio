import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  type InstallInput,
  LOCK_FILE,
  planEditedRuns,
  planInstall,
  planRemove,
  readLock,
} from "./apply";
import { buildPlans } from "./build";
import { extensionSchema } from "./extension";
import { withWorkflowsPoint } from "./fixtures";

// An extension with workflows (ADR 0097): how the engine of an application is given them.

const KEY = "acme--stripe";
const SDK = `import { event, workflow } from "@neithly-com/sdk";\n`;
const PAID = `${SDK}import { z } from "zod";\nexport default event("Payment received", { orderId: z.string() });\n`;
const THANK = `${SDK}import paid from "./paid.event";\nexport default workflow("Thank", { on: paid }, () => 1);\n`;
const CLEAN = `${SDK}export default workflow("Clean up", { every: "day at 8:00" }, () => 1);\n`;
const FILES = { "src/paid.event.ts": PAID, "src/thank.workflow.ts": THANK };

const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": "catalog:\n  zod: ^4.6.7\n",
  "apps/api/package.json": `{ "name": "api" }\n`,
  "apps/api/src/app.module.ts": `import { Module } from "@nestjs/common";\n\n@Module({ imports: [] })\nexport class AppModule {}\n`,
  "apps/api/src/workflows/workflows.module.ts":
    "export class WorkflowsModule {\n  static forFeature({ events }) {}\n}\n",
  "packages/workflow/src/registry.ts": "schedule?: string;\n",
};
const LIST = "apps/api/src/extensions.ts";

function install(
  files: Record<string, string>,
  project = PROJECT,
  input: Partial<InstallInput> = {},
) {
  const result = planInstall({
    extension: extensionSchema.parse({
      manifest: 2,
      kind: "module",
      id: "acme/stripe",
      name: "Stripe",
      version: "1.0.0",
      targets: ["nestjs"],
    }),
    plan: buildPlans({ id: "acme/stripe", targets: ["nestjs"] }, files).plans[0]!.plan,
    settings: {},
    apps: [{ folder: "api", kind: "nestjs" }],
    source: { repository: "acme/stripe", folder: "", commit: "c".repeat(40) },
    extensionFile: (path) => files[path],
    projectFile: (path) => project[path],
    sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
    ...input,
  });
  return { ...result, after: applied(project, result.changes) };
}

function applied(
  project: Record<string, string>,
  changes: { path: string; content: string | null }[],
) {
  const next = { ...project };
  for (const { path, content } of changes) {
    if (content === null) delete next[path];
    else next[path] = content;
  }
  return next;
}

it("is refused until an update can keep the code of the runs under way", () => {
  const { problems, changes } = install(FILES);
  expect(problems).toEqual(["apps/api has no hook point for the workflow src/thank.workflow.ts"]);
  expect(changes).toEqual([]);
});

describe("once an application takes workflows", () => {
  let takeBack = () => {};
  beforeAll(() => {
    takeBack = withWorkflowsPoint();
  });
  afterAll(() => takeBack());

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

  describe("then is updated", () => {
    const BODY = `async ({ step }) => { await step("Send", () => send(1)); }`;
    const V1 = {
      ...FILES,
      "src/send.ts": `import { orders } from "./orders";\nexport const send = (id: number) => orders + id;\n`,
      "src/orders.ts": "export const orders = 1;\n",
      "src/thank.workflow.ts": THANK.replace("() => 1", BODY).replace(
        "import paid",
        `import { send } from "./send";\nimport paid`,
      ),
    };
    const OTHER = {
      ...V1,
      "src/thank.workflow.ts": V1["src/thank.workflow.ts"].replace(`"Send"`, `"Email"`),
      "src/send.ts": "export const send = (id: number) => id;\n",
    };
    const { "src/thank.workflow.ts": _, "src/paid.event.ts": __, ...NONE } = V1;
    const first = () => install(V1).after;
    const update = (
      files: Record<string, string>,
      project: Record<string, string>,
      input: Partial<InstallInput> = {},
    ) => install(files, project, { eventUsers: () => [], ...input });
    const locked = (after: Record<string, string>) => readLock(after[LOCK_FILE]).extensions[KEY]!;
    const remove = (project: Record<string, string>) => {
      const result = planRemove({
        slug: KEY,
        deleteTables: true,
        projectFile: (path) => project[path],
        sdkFiles: [],
      });
      expect(result.problems).toEqual([]);
      return applied(project, result.changes);
    };
    const keptAt = (path: string) => `packages/${KEY}/kept/thank.v1/src/${path}`;

    it("lets the runs under way go on with what only a step does", () => {
      const { after, warnings } = update(
        { ...V1, "src/orders.ts": OTHER["src/send.ts"] },
        first(),
        { baseFile: (path) => V1[path as keyof typeof V1] },
      );
      expect(warnings).toEqual([]);
      expect(locked(after).workflows).toEqual([{ file: "src/thank.workflow.ts", label: "Thank" }]);
      expect(Object.keys(after).filter((path) => path.includes("/kept/"))).toEqual([]);
    });

    it("keeps the code of the runs under way, as the project had it, when its steps change", () => {
      const before = first();
      const own = `packages/${KEY}/src/send.ts`;
      before[own] = `// Ours\n${before[own]}`;
      const { after, warnings, problems } = update(OTHER, before);
      expect(problems).toEqual([]);
      expect(warnings).toContain(
        "Stripe 1.0.0 changes the workflow Thank: its runs under way end with the code they started with, kept in the project",
      );
      expect(after[keptAt("send.ts")]).toBe(before[own]);
      expect(after[keptAt("orders.ts")]).toBe(V1["src/orders.ts"]);
      expect(after[keptAt("thank.workflow.ts")]).toContain(`from "../../../src/paid.event"`);
      expect(after[LIST]).toContain(
        `{ versions: { "thank": 2 }, kept: [{ name: "thank", version: 1, workflow: acmeStripe2 }] }`,
      );
      expect(after[LIST]).toContain(`from "@repo/${KEY}/kept/thank.v1/src/thank.workflow"`);
      expect(locked(after).files).toContain("kept/thank.v1/src/send.ts");
    });

    it("keeps each former version once, through the updates that change nothing", () => {
      const second = update(OTHER, first()).after;
      expect(update(OTHER, second).after).toEqual(second);
      const third = update(V1, second).after;
      expect(locked(third).workflows).toMatchObject([{ version: 3 }]);
      expect(locked(third).keptWorkflows!.map(({ version }) => version)).toEqual([1, 2]);
    });

    it("tells it of what the merge gave, not of the release alone", () => {
      const path = `packages/${KEY}/src/thank.workflow.ts`;
      const before = first();
      const ours = before[path]!.replace("send(1)", "send(2)");
      const { after } = update(
        OTHER,
        { ...before, [path]: ours },
        {
          baseFile: (file) => V1[file as keyof typeof V1],
          mergedFile: (file) => (file === path ? ours : undefined),
        },
      );
      expect(after[path]).toBe(ours);
      expect(locked(after).workflows).toEqual([{ file: "src/thank.workflow.ts", label: "Thank" }]);
    });

    it("keeps one the new version drops, with the event it reads, and starts it no more", () => {
      const { after, warnings, problems } = update(NONE, first());
      expect(problems).toEqual([]);
      expect(warnings).toEqual([
        "Stripe 1.0.0 no longer has the workflow Thank: its runs under way end with the code kept in the project, and nothing starts it any more",
      ]);
      expect(after[keptAt("thank.workflow.ts")]).toContain(`from "../../paid.event"`);
      expect(after[`packages/${KEY}/kept/paid.event.ts`]).toBeDefined();
      // Its code may still send it.
      expect(after[LIST]).toContain(`events: { "paid": acmeStripe0 }`);
      expect(after[LIST]).toContain(`workflowsModule(own, {  }, WORKFLOW_PARTS, { versions: {  }`);
      const back = update(V1, after).after;
      expect(locked(back).workflows).toMatchObject([{ version: 2 }]);
      expect(back[keptAt("thank.workflow.ts")]).toContain(`from "../../../src/paid.event"`);
      expect(readLock(back[LOCK_FILE]).workflowVersions).toBeUndefined();
    });

    it("forgets the code a person removed once its runs were over, but not its number", () => {
      const dropped = update(NONE, first()).after;
      const cleaned = Object.fromEntries(
        Object.entries(dropped).filter(([path]) => !path.includes("/kept/thank.v1/")),
      );
      const { after } = update(NONE, cleaned);
      expect(locked(after).keptWorkflows).toBeUndefined();
      expect(after[LIST]).not.toContain("kept");
      expect(readLock(after[LOCK_FILE]).workflowVersions).toEqual({ [KEY]: { thank: 1 } });
      expect(locked(update(V1, after).after).workflows).toMatchObject([{ version: 2 }]);
    });

    it("takes the next number when it is added again after its removal", () => {
      const gone = remove(update(OTHER, first()).after);
      expect(Object.keys(gone).filter((path) => path.startsWith(`packages/${KEY}`))).toEqual([]);
      const lock = readLock(gone[LOCK_FILE]);
      expect(lock).toMatchObject({ version: 6, workflowVersions: { [KEY]: { thank: 2 } } });
      const again = install(V1, gone).after;
      expect(locked(again).workflows).toMatchObject([{ version: 3 }]);
      expect(locked(again).keptWorkflows).toBeUndefined();
      expect(readLock(remove(again)[LOCK_FILE]).workflowVersions).toEqual({ [KEY]: { thank: 3 } });
    });

    describe("or edited by hand", () => {
      const path = `packages/${KEY}/src/thank.workflow.ts`;
      const commit = (head: Record<string, string>, next: Record<string, string>) =>
        applied(
          next,
          planEditedRuns({ headFile: (file) => head[file], projectFile: (file) => next[file] }),
        );
      const edited = (from: Record<string, string>, step: string) => ({
        ...from,
        [path]: from[path]!.replace(/step\("[^"]*"/, `step("${step}"`),
      });

      it("keeps the code of the runs under way with the commit", () => {
        const head = first();
        const next = edited(head, "Email");
        const after = commit(head, next);
        expect(after[path]).toBe(next[path]);
        expect(after[keptAt("thank.workflow.ts")]).toContain(`step("Send"`);
        expect(after[keptAt("send.ts")]).toBe(V1["src/send.ts"]);
        expect(locked(after)).toMatchObject({
          workflows: [{ version: 2 }],
          keptWorkflows: [{ name: "thank", version: 1 }],
        });
        expect(locked(after).files).toContain("kept/thank.v1/src/orders.ts");
        expect(after[LIST]).toContain(`versions: { "thank": 2 }`);
        const third = commit(after, edited(after, "Print"));
        expect(locked(third).keptWorkflows!.map(({ version }) => version)).toEqual([1, 2]);
      });

      it("writes nothing when the runs go on, or when the update set the version itself", () => {
        const head = first();
        const send = `packages/${KEY}/src/send.ts`;
        const updated = update(OTHER, head).after;
        for (const next of [head, { ...head, [send]: `${head[send]}// Ours\n` }, updated]) {
          expect(commit(head, next)).toEqual(next);
        }
        // A conflict of the update solved in the same commit.
        const solved = edited(updated, "Print");
        expect(commit(head, solved)).toEqual(solved);
        expect(commit(PROJECT, head)).toEqual(head);
        expect(commit(head, PROJECT)).toEqual(PROJECT);
      });
    });
  });
});
