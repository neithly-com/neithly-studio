import { describe, expect, it } from "vitest";

import { indexProject } from "./index";

const workflow = (
  settings: string,
  contract: string,
  run = "",
) => `import { launch } from "@repo/workflow";

@Workflow({ ${settings} })
export class SomeWorkflow implements WorkflowRun<${contract}> {
  async run() {${run}}
}
`;
const found = (files: Record<string, string>) =>
  indexProject(Object.entries(files).map(([path, text]) => ({ path, text })))
    .problems.filter(({ code }) => code === "caller-without-route" || code === "users-written")
    .map(({ severity, code, path }) => [severity, code, path]);

const A = "apps/api/src/orders/workflows/a.workflow.ts";
const B = "apps/api/src/orders/workflows/b.workflow.ts";
const TAKES = "Input, unknown, CurrentUser";

describe("a workflow that takes the signed-in user", () => {
  it("is an error when an event or a schedule starts it, not its route", () => {
    expect(
      found({ [A]: workflow('slug: "a", trigger: { type: "event", event: "order.paid" }', TAKES) }),
    ).toEqual([["error", "caller-without-route", A]]);
    expect(found({ [A]: workflow('slug: "a", trigger: { type: "cron" }', TAKES) })).toHaveLength(1);
    expect(found({ [A]: workflow('slug: "a", trigger: { type: "http" }', TAKES) })).toEqual([]);
    expect(
      found({ [A]: workflow('slug: "a", trigger: { type: "event", event: "x" }', "Input") }),
    ).toEqual([]);
  });

  it("is an error of the workflow that launches it", () => {
    const launcher = workflow(
      'slug: "b", trigger: { type: "http" }',
      "Input",
      'await launch("a", {});',
    );
    expect(
      found({ [A]: workflow('slug: "a", trigger: { type: "http" }', TAKES), [B]: launcher }),
    ).toEqual([["error", "caller-without-route", B]]);
    expect(
      found({ [A]: workflow('slug: "a", trigger: { type: "http" }', "Input"), [B]: launcher }),
    ).toEqual([]);
  });
});

describe("code that writes the signed-in users", () => {
  const imports = 'import { authUsersTable } from "@repo/db/schema";\n';

  it.each([
    ["a workflow", A],
    ["a function", "apps/api/src/orders/a.function.ts"],
    ["a controller", "apps/api/src/orders/orders.controller.ts"],
  ])("is an error in %s, whatever the write", (_, path) => {
    for (const write of [
      "insert(authUsersTable)",
      "update(authUsersTable)",
      "delete(authUsersTable)",
    ])
      expect(
        found({ [path]: `${imports}class A { async a() { await this.db.${write}; } }` }),
      ).toEqual([["error", "users-written", path]]);
  });

  it("leaves the controller the tool writes with the signed-in users (D1)", () => {
    const path = "apps/shop/src/admin/data/people.controller.ts";
    expect(
      found({
        [path]: `${imports}class A { async a() { await this.db.update(authUsersTable); } }`,
      }),
    ).toEqual([]);
  });

  it("is seen under another name, and in a transaction", () => {
    const text = `import { authUsersTable as people } from "@repo/db/schema";
class A { async a() { await this.db.transaction(async (tx) => { await tx.update(people).set({ role: "admin" }); }); } }`;
    expect(found({ [A]: text })).toHaveLength(1);
  });

  it("leaves a read, and a write of another table", () => {
    const text = `${imports}class A { async a() {
      await this.db.select().from(authUsersTable);
      await this.db.update(ordersTable).set({ buyer: 1 });
    } }`;
    expect(found({ [A]: text })).toEqual([]);
  });
});
