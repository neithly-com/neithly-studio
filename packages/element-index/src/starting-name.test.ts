import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { applyChanges, editWorkflow, namesAt, readFile, startingName } from "./index";
import type { IndexedWorkflow, OutlineNode } from "./index";
import { walkOutline } from "./index";

// What a new condition of the form tests: a name the code has there. A name no code declares
// (`value`) made the checks fail with TS2304 « Cannot find name ».

const PATH = "apps/api/src/orders/workflows/x.workflow.ts";
const HEAD = `type Input = { email: string; total: number };
declare function Workflow(options: unknown): ClassDecorator;
declare function step(key: string, run: () => unknown): Promise<{ id: string }>;
`;
const flow = (run: string, body: string) => `${HEAD}
@Workflow({ slug: "x", name: "X", version: 1, trigger: { type: "manual" }, input: {} })
export class XWorkflow {
  async ${run} {
${body}
  }
}
`;

const WITH_INPUT = flow(
  "run(input: Input)",
  "    if (true) {\n      return {};\n    }\n    return {};",
);
const AFTER_STEP = flow(
  "run(input: Input)",
  '    const made = await step("made", () => ({ id: "1" }));\n    if (true) {\n      return made;\n    }\n    return {};',
);
const IN_LOOP = flow(
  "run(input: Input)",
  "    for (const item of [1, 2]) {\n      if (true) {\n        return item;\n      }\n    }\n    return {};",
);
const NO_INPUT = flow("run()", "    if (true) {\n      return {};\n    }\n    return {};");

const ifOf = (text: string) => {
  const workflow = readFile(PATH, text).elements.find(
    (element): element is IndexedWorkflow => element.kind === "workflow",
  );
  const parts: OutlineNode[] = [];
  walkOutline(workflow?.outline ?? [], (node) => {
    parts.push(node);
  });
  return parts.find((node) => node.kind === "if")!.at.from;
};

/** The file once the form wrote a new condition, as its « Ajouter une condition » does. */
const written = (text: string) => {
  const at = ifOf(text);
  const name = startingName(namesAt(text, at));
  const result = editWorkflow(PATH, text, {
    kind: "condition",
    at,
    value: { expression: `${name} === null` },
  });
  if ("refused" in result) throw new Error(result.refused);
  return { name, text: applyChanges(text, result.changes) };
};

/** The codes of the errors TypeScript finds in the file. */
const errorsOf = (text: string) => {
  const folder = mkdtempSync(join(tmpdir(), "starting-name-"));
  try {
    writeFileSync(join(folder, "x.workflow.ts"), text);
    writeFileSync(
      join(folder, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          target: "es2022",
          module: "esnext",
          moduleResolution: "bundler",
          experimentalDecorators: true,
          types: [],
        },
        files: ["x.workflow.ts"],
      }),
    );
    try {
      execFileSync(join(import.meta.dirname, "../../../node_modules/.bin/tsc"), ["-p", folder], {
        encoding: "utf8",
      });
      return [];
    } catch (failure) {
      const output = (failure as { stdout?: string }).stdout ?? "";
      return [...output.matchAll(/error (TS\d+)/g)].map((match) => match[1]);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};

describe("the name a new condition tests", () => {
  it("is the input when the code has it there, else the first name in scope, else input", () => {
    expect(startingName(namesAt(WITH_INPUT, ifOf(WITH_INPUT)))).toBe("input");
    expect(startingName(namesAt(IN_LOOP, ifOf(IN_LOOP)))).toBe("input");
    expect(startingName(namesAt(NO_INPUT, ifOf(NO_INPUT)))).toBe("input");
    expect(startingName([{ name: "made", origin: "step" }])).toBe("made");
    expect(
      startingName([
        { name: "Workflow", origin: "module" },
        { name: "later", origin: "step", passed: true },
        { name: "item", origin: "loop" },
      ]),
    ).toBe("item");
  });

  it("compiles once written: no name the code does not declare", () => {
    for (const text of [WITH_INPUT, AFTER_STEP, IN_LOOP]) {
      const { name, text: after } = written(text);
      expect(after).toContain(`if (${name} === null) {`);
      expect(errorsOf(after)).not.toContain("TS2304");
    }
    // What the form wrote before: `value` is declared nowhere.
    expect(errorsOf(WITH_INPUT.replace("if (true)", "if (value === null)"))).toContain("TS2304");
  }, 60_000);
});
