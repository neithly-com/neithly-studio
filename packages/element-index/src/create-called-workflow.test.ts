import { describe, expect, it } from "vitest";

import { createCalledWorkflow } from "./create-called-workflow";
import { readFile } from "./read-file";

const APP = "apps/api/src/app.module.ts";
const appModule = `import { Module } from "@nestjs/common";

import { HealthModule } from "#src/health/health.module";

@Module({
  imports: [HealthModule],
})
export class AppModule {}
`;

describe("a workflow written whole for an extension to call (#2002)", () => {
  const made = createCalledWorkflow(
    { folder: "apps/api/src/people", slug: "new-person", source: "export {};\n" },
    { path: APP, text: appModule },
  );

  it("is written in a module of its own, listed in the application", () => {
    if ("refused" in made) throw new Error(made.refused);
    const byPath = new Map(made.files.map((file) => [file.path, file]));
    expect([...byPath.keys()].toSorted()).toEqual([
      APP,
      "apps/api/src/people/people.module.ts",
      "apps/api/src/people/workflows/new-person.workflow.ts",
    ]);
    expect(byPath.get(APP)?.text).toContain("PeopleModule");
    const module = byPath.get("apps/api/src/people/people.module.ts")?.text ?? "";
    expect(module).toContain("providers: [NewPersonWorkflow]");
    expect(module).toContain('from "#src/people/workflows/new-person.workflow"');
    expect(byPath.get("apps/api/src/people/workflows/new-person.workflow.ts")?.text).toBe(
      "export {};\n",
    );
    // What is written reads again.
    expect(readFile(module, "apps/api/src/people/people.module.ts")).toBeDefined();
  });

  it("serves no route: nothing outside the extension can start it", () => {
    if ("refused" in made) throw new Error(made.refused);
    expect(made.files.some((file) => /controller/.test(file.path))).toBe(false);
  });

  it("is refused where the module cannot be made", () => {
    const refused = createCalledWorkflow(
      { folder: "src/people", slug: "new-person", source: "" },
      { path: APP, text: appModule },
    );
    expect("refused" in refused).toBe(true);
  });
});
