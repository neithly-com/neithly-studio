import { describe, expect, it } from "vitest";

import { applyChanges, editWorkflow } from "./edit";

const PATH = "apps/api/src/orders/workflows/ship.workflow.ts";
const IMPORT = 'import { type CurrentUser } from "#src/apps/user.guard";\n';

const workflow = ({
  imports = "",
  contract = "WorkflowRun<Input>",
  parameters = "",
  body = "",
} = {}) => ({
  path: PATH,
  text: `import { z } from "zod";

${imports}import { Workflow, type WorkflowRun } from "#src/workflows/workflow.decorator";

type Input = { id: string };

@Workflow({ slug: "ship", name: "Ship" })
export class ShipWorkflow implements ${contract} {
  async run(${parameters}) {${body}}
}
`,
});

/** The file of its workflow once it takes the user, or no longer does. */
function withCaller(file: { path: string; text: string }, takes: boolean) {
  const result = editWorkflow(file.path, file.text, {
    kind: "workflow-caller",
    workflow: 0,
    takes,
  });
  return "refused" in result ? result : { text: applyChanges(file.text, result.changes) };
}

describe("a workflow that takes the signed-in user of its route (ADR 0069)", () => {
  it.each([
    ["WorkflowRun<Input>", "WorkflowRun<Input, unknown, CurrentUser>"],
    ["WorkflowRun<Input, Order>", "WorkflowRun<Input, Order, CurrentUser>"],
    ["WorkflowRun", "WorkflowRun<unknown, unknown, CurrentUser>"],
  ])("says it in what it implements: %s", (before, after) => {
    const taking = workflow({ imports: IMPORT, contract: after });

    expect(withCaller(workflow({ contract: before }), true)).toEqual({
      text: taking.text,
    });
    // Asked again, nothing changes.
    expect(withCaller(taking, true)).toEqual({ text: taking.text });
  });

  it("no longer takes it, the parameter its code does not read gone too", () => {
    const taking = workflow({
      imports: IMPORT,
      contract: "WorkflowRun<Input, unknown, CurrentUser>",
      parameters: "input: Input, currentUser: CurrentUser",
      body: " return input.id; ",
    });

    expect(withCaller(taking, false)).toEqual({
      text: workflow({ parameters: "input: Input", body: " return input.id; " }).text,
    });
  });

  it("keeps the type its run gives", () => {
    const taking = workflow({
      imports: IMPORT,
      contract: "WorkflowRun<Input, Order, CurrentUser>",
    });

    expect(withCaller(taking, false)).toEqual({
      text: workflow({ contract: "WorkflowRun<Input, Order>" }).text,
    });
  });

  it("refuses to take away a user its code reads", () => {
    const taking = workflow({
      imports: IMPORT,
      contract: "WorkflowRun<Input, unknown, CurrentUser>",
      parameters: "input: Input, currentUser: CurrentUser",
      body: " return currentUser.id; ",
    });

    expect(withCaller(taking, false)).toEqual({
      refused: expect.stringContaining("currentUser"),
    });
  });

  it("refuses a class that does not say what it implements", () => {
    const text = workflow().text.replace(" implements WorkflowRun<Input>", "");

    expect(withCaller({ path: PATH, text }, true)).toEqual({
      refused: expect.stringContaining("ShipWorkflow"),
    });
  });
});
