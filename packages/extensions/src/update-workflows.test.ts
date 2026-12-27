import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { type InstallInput, LOCK_FILE, planEditedRuns, planRemove, readLock } from "./apply";
import { withWorkflowsPoint } from "./fixtures";
import { FILES, KEY, LIST, PROJECT, THANK, applied, install } from "./workflows.fixture";

// The workflows of an extension updated, removed or edited by hand (ADR 0097): their runs under way end
// with the code they started with.

describe("the workflows of an extension updated", () => {
  let takeBack = () => {};
  beforeAll(() => {
    takeBack = withWorkflowsPoint();
  });
  afterAll(() => takeBack());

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
    const { after, warnings } = update({ ...V1, "src/orders.ts": OTHER["src/send.ts"] }, first(), {
      baseFile: (path) => V1[path as keyof typeof V1],
    });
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

  it("keeps the code committed, not what the drafts over it say", () => {
    const head = first();
    const path = `packages/${KEY}/src/thank.workflow.ts`;
    const drafts = { ...head, [path]: head[path]!.replace(`"Send"`, `"Post"`) };
    const input = { headFile: (file: string) => head[file] };
    const { after } = update(OTHER, drafts, input);
    expect(after[keptAt("thank.workflow.ts")]).toContain(`step("Send"`);
    // Updated again before any commit: what the first update kept is still there.
    const again = update(V1, after, input).after;
    expect(again[keptAt("thank.workflow.ts")]).toBe(after[keptAt("thank.workflow.ts")]);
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
