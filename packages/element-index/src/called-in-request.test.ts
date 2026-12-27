import { describe, expect, it } from "vitest";

import { readFile } from "./read-file";

// The workflow « New person » is called in the request: its lone insert is not told as doubled (#2317).

const workflow = (slug: string) => `import { Inject } from "@nestjs/common";
import { type Db, usersTable } from "@repo/db";
import { Step } from "@repo/workflow";
import { z } from "zod";

import { Workflow, type WorkflowRun } from "#src/workflows/workflow.decorator";
import { WORKFLOW_DB } from "#src/workflows/workflows.module";

export const newPersonInput = z.object({ email: z.string().email() });
type Input = z.output<typeof newPersonInput>;

@Workflow({ slug: "${slug}", name: "A workflow", trigger: { type: "http" }, input: newPersonInput })
export class AWorkflow implements WorkflowRun<Input> {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: Input) {
    return this.add(input);
  }

  @Step()
  async add(input: Input) {
    const [created] = await this.db.insert(usersTable).values({ email: input.email }).returning({ id: usersTable.id });
    return created;
  }
}
`;

const codes = (slug: string) =>
  readFile("apps/api/src/people/workflows/a.workflow.ts", workflow(slug)).problems.map(
    ({ code }) => code,
  );

describe("the workflow called in the request (#2317)", () => {
  it("does not tell the lone insert of « New person » as written twice", () => {
    expect(codes("new-person")).toEqual([]);
  });

  it("reads the slug of the decorator, not a word of the file", () => {
    const other = workflow("sign-up").replace(
      "export class",
      `// slug: "new-person"\nexport class`,
    );
    expect(
      readFile("apps/api/src/people/workflows/a.workflow.ts", other).problems.map(
        ({ code }) => code,
      ),
    ).toEqual(["db-write-not-transactional"]);
  });

  it("still tells it of any other workflow", () => {
    expect(codes("sign-up")).toEqual(["db-write-not-transactional"]);
  });
});
