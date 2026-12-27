import { describe, expect, it } from "vitest";

import { readFile } from "./index";

const PATH = "apps/api/src/orders/workflows/ship.workflow.ts";

const workflow = (run: string, extra = "") => `import { Step } from "@repo/workflow";

import { Workflow } from "#src/workflows/workflow.decorator";

@Workflow({ slug: "ship", trigger: { type: "manual" } })
export class ShipWorkflow {
  async run(input: { id: string; fast: boolean }) {
${run}
  }

  @Step()
  async pack(id: string) {
    return id;
  }

  @Step()
  async post(id: string) {
    return id;
  }
${extra}
}
`;

const hidden = (text: string) =>
  readFile(PATH, text).problems.filter(
    (problem) => problem.code === "step-in-method" || problem.code === "step-in-ternary",
  );

describe("steps the editor does not draw as blocks (#2162)", () => {
  it("names a private method that makes a step, and the line of the step", () => {
    const text = workflow(
      "    await this.prepare(input.id);",
      "\n  async prepare(id: string) {\n    await this.pack(id);\n  }",
    );
    const [problem] = hidden(text);
    expect(hidden(text)).toHaveLength(1);
    expect(problem?.code).toBe("step-in-method");
    expect(problem?.severity).toBe("warning");
    expect(problem?.message).toContain("prepare()");
    expect(problem?.message).toContain(
      `line ${text.split("\n").findIndex((l) => l.includes("await this.pack(id)")) + 1}`,
    );
  });

  it("says nothing of a private method that makes no step", () => {
    const text = workflow(
      "    await this.pack(input.id);\n    this.note(input.id);",
      "\n  note(id: string) {\n    return id.length;\n  }",
    );
    expect(hidden(text)).toEqual([]);
  });

  it("says nothing of a step called from run, as the editor draws it", () => {
    expect(
      hidden(workflow("    await this.pack(input.id);\n    await this.post(input.id);")),
    ).toEqual([]);
  });

  it("warns of a step in a ternary", () => {
    const text = workflow(
      "    input.fast ? await this.pack(input.id) : await this.post(input.id);",
    );
    expect(hidden(text).map((problem) => problem.code)).toEqual(["step-in-ternary"]);
  });

  it("says nothing of a ternary with no step", () => {
    expect(
      hidden(workflow("    const n = input.fast ? 1 : 2;\n    await this.pack(String(n));")),
    ).toEqual([]);
  });
});
