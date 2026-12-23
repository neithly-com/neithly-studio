import { describe, expect, it } from "vitest";

import {
  applyChanges,
  type Edit,
  editWorkflow,
  indexProject,
  isIndexSource,
  readFile,
  withDrafts,
  withTypedNodeCalls,
} from "./index";
import type { IndexedWorkflow, NodeCall } from "./types";
import { walkOutline } from "./workflow";

// The nodes of the extensions as functions of the application (ADR 0068): read in what the tool
// writes, in the steps that call them, written by the editor, and put in place of the old calls.

const EXTENSIONS = {
  path: "apps/api/src/extensions.ts",
  text: `import { type InstalledExtension, nodeCalls, nodeRunner } from "@repo/extension-sdk/nestjs";
import neithlyComBasicAuth0 from "@repo/neithly-com--basic-auth/src/login.route";
import neithlyComBasicAuth1 from "@repo/neithly-com--basic-auth/src/hash-password.node";

export const EXTENSIONS: InstalledExtension[] = [
  { slug: "neithly-com--basic-auth", nodes: { "hash-password": neithlyComBasicAuth1 } },
];
export const runExtensionNode = nodeRunner(EXTENSIONS);

/** The nodes of neithly-com/basic-auth, called in a step of a workflow. */
export const BasicAuth = nodeCalls(EXTENSIONS, "neithly-com--basic-auth", {
  hashPassword: neithlyComBasicAuth1,
});
`,
};
const NODE = {
  path: "packages/neithly-com--basic-auth/src/hash-password.node.ts",
  text: `import { defineNode } from "@repo/extension-sdk";
import { z } from "zod";

export default defineNode({
  name: "Hash a password",
  input: z.object({ password: z.string().min(8), cost: z.number().optional() }),
  run: () => null,
});
`,
};
const PATH = "apps/api/src/users/workflows/sign-up.workflow.ts";
const workflowWith = (
  statement: string,
  imports = 'import { BasicAuth } from "#src/extensions";',
) => `import { Step, Workflow } from "@repo/workflow";

${imports}

type Input = { password: string };

@Workflow({ slug: "sign-up", name: "Sign up", version: 1, trigger: { type: "manual" } })
export class SignUpWorkflow {
  async run(input: Input) {
    const hash = await this.hash();
    return { hash };
  }

  @Step()
  async hash() {
    ${statement}
  }
}
`;
const OLD_IMPORT = 'import { runExtensionNode } from "#src/extensions";';
const old = (input: string) =>
  `return runExtensionNode("neithly-com--basic-auth", "hash-password", ${input});`;

const index = (text: string) => indexProject([EXTENSIONS, NODE, { path: PATH, text }]);
const workflowIn = (elements: readonly { kind: string }[]) =>
  elements.find((element): element is IndexedWorkflow => element.kind === "workflow")!;
function nodeOf(workflow: IndexedWorkflow) {
  let found: { at: number; node?: NodeCall | undefined } | undefined;
  walkOutline(workflow.outline, (node) => {
    if (node.kind === "step") found ??= { at: node.at.from, node: node.node };
  });
  return found!;
}

describe("the call of a node, read", () => {
  it("names the node of a typed call from the extensions of its application, with its fields", () => {
    const text = workflowWith("return BasicAuth.hashPassword({ password: input.password });");
    expect(nodeOf(workflowIn(index(text).elements)).node).toMatchObject({
      calls: { object: "BasicAuth", function: "hashPassword" },
      extension: "neithly-com--basic-auth",
      node: "hash-password",
      input: {
        fields: [{ name: "password", value: { kind: "reference", code: "input.password" } }],
      },
    });
  });

  it("reads the call by two names, which an older application has", () => {
    const { elements } = readFile(PATH, workflowWith(old('{ password: "" }'), OLD_IMPORT));
    const { node } = nodeOf(workflowIn(elements));
    expect(node).toMatchObject({
      extension: "neithly-com--basic-auth",
      node: "hash-password",
      input: { fields: [{ name: "password", value: { kind: "fixed", fixed: "" } }] },
    });
    expect(node?.calls).toBeUndefined();
  });

  it("gives the code of an input that is not written field by field", () => {
    const text = workflowWith("return BasicAuth.hashPassword({ ...input });");
    expect(nodeOf(workflowIn(index(text).elements)).node?.input).toEqual({ code: "{ ...input }" });
  });

  it("keeps as code a step that does more than call its node", () => {
    for (const body of [
      'const a = await BasicAuth.hashPassword({ password: "" });\n    return a.hash;',
      'if (ready) return BasicAuth.hashPassword({ password: "" });',
      'return BasicAuth.hashPassword(await BasicAuth.hashPassword({ password: "" }));',
    ]) {
      expect(nodeOf(workflowIn(index(workflowWith(body)).elements)).node, body).toBeUndefined();
    }
    const comment =
      '// Kept as sign-up keeps it.\n    return BasicAuth.hashPassword({ password: "" });';
    expect(nodeOf(workflowIn(index(workflowWith(comment)).elements)).node).toBeDefined();
  });

  it("leaves a call to something else, or a node of another application, without a node", () => {
    const elsewhere = workflowWith(
      "return BasicAuth.hashPassword({});",
      'import { BasicAuth } from "#src/users/basic-auth";',
    );
    expect(nodeOf(workflowIn(index(elsewhere).elements)).node).toBeUndefined();
    const text = workflowWith("return BasicAuth.hashPassword({});");
    const other = indexProject([
      { ...EXTENSIONS, path: "apps/billing/src/extensions.ts" },
      NODE,
      { path: PATH, text },
    ]);
    expect(nodeOf(workflowIn(other.elements)).node).not.toHaveProperty("extension");
  });

  it("reads what an extension calls the fields of a node, in one or both languages", () => {
    const fields = `fields: {
    password: { label: { en: "Password", fr: "Mot de passe" } },
    cost: { label: "Cost" },
    other: { label: LABEL },
  },
  run:`;
    const [node] = readFile(NODE.path, NODE.text.replace("run:", fields)).elements;
    expect(node).toMatchObject({
      fieldLabels: {
        password: { en: "Password", fr: "Mot de passe" },
        cost: { en: "Cost", fr: "Cost" },
      },
    });
    expect(node).not.toHaveProperty("fieldLabels.other");
    expect(readFile(NODE.path, NODE.text).elements[0]).not.toHaveProperty("fieldLabels");
  });

  it("says how each application calls a node, a draft of the node included", () => {
    expect(isIndexSource(EXTENSIONS.path)).toBe(true);
    expect(isIndexSource("packages/db/src/extensions.ts")).toBe(false);
    const calledAs = [{ app: "api", object: "BasicAuth", function: "hashPassword" }];
    const { elements } = indexProject([EXTENSIONS, NODE]);
    expect(elements).toEqual([expect.objectContaining({ kind: "node", calledAs })]);
    const draft = readFile(NODE.path, NODE.text.replace("Hash a password", "Hash"));
    expect(withDrafts(elements, [draft])).toEqual([
      expect.objectContaining({ label: { en: "Hash", fr: "Hash" }, calledAs }),
    ]);
  });
});

describe("the call of a node, written", () => {
  const edited = (text: string, edit: Edit) => {
    const result = editWorkflow(PATH, text, edit);
    return "refused" in result ? result.refused : applyChanges(text, result.changes);
  };
  const insert = (text: string) =>
    edited(text, {
      kind: "insert",
      place: { first: "run" },
      part: {
        kind: "step",
        name: "hashPassword",
        does: "node",
        extension: "neithly-com--basic-auth",
        node: "hash-password",
        call: { object: "BasicAuth", function: "hashPassword" },
        fields: [
          { name: "password", type: "text" },
          { name: "roles", type: "text", array: true },
          { name: "cost", type: "number", optional: true },
          { name: "kind", type: "enum" },
          { name: "since", type: "date" },
          { name: "x-id", type: "number" },
        ],
      },
    });

  it("adds a step with the function, each required field given an empty value of its type", () => {
    const text = insert(workflowWith("return 1;", ""));
    expect(text).toContain('import { BasicAuth } from "#src/extensions";\n');
    expect(text).toContain(
      'return BasicAuth.hashPassword({ password: "", roles: [], "x-id": 0 });\n',
    );
    expect(text).not.toContain("runExtensionNode");
  });

  it("refuses it where the file has that name from elsewhere", () => {
    const text = workflowWith("return 1;", 'import { BasicAuth } from "#src/users/basic-auth";');
    expect(insert(text)).toMatch(/BasicAuth/);
    expect(insert(text)).not.toContain("class");
  });

  const field = (text: string, name: string, value: string | undefined) =>
    edited(text, {
      kind: "field",
      in: "input",
      at: nodeOf(workflowIn(readFile(PATH, text).elements)).at,
      name,
      value: value === undefined ? undefined : { reference: value },
    });

  it("sets a field, in both forms, and passes what it reads of the run to the step", () => {
    const typed = field(
      workflowWith('return BasicAuth.hashPassword({ password: "" });'),
      "password",
      "input.password",
    );
    expect(typed).toContain("return BasicAuth.hashPassword({ password: input.password });");
    expect(typed).toContain("async hash(input: Input) {");
    expect(typed).toContain("await this.hash(input);");
    expect(
      field(workflowWith(old('{ password: "" }'), OLD_IMPORT), "cost", "input.cost"),
    ).toContain(old('{ password: "", cost: input.cost }'));
  });

  it("takes a field off, and keeps an empty object for the last one", () => {
    const text = workflowWith('return BasicAuth.hashPassword({ password: "", cost: 1 });');
    const without = field(text, "cost", undefined);
    expect(without).toContain('BasicAuth.hashPassword({ password: "" });');
    expect(field(without, "password", undefined)).toContain("BasicAuth.hashPassword({});");
    // A call with nothing yet, which a person may have started.
    expect(
      field(workflowWith("return BasicAuth.hashPassword();"), "password", "input.password"),
    ).toContain("BasicAuth.hashPassword({ password: input.password });");
  });

  it("refuses a step that runs no node, and an input in code", () => {
    expect(field(workflowWith("return 1;"), "password", "input.password")).toBe(
      "This step does not run a node of an extension.",
    );
    const spread = workflowWith("return BasicAuth.hashPassword({ ...input });");
    expect(field(spread, "password", "input.password")).toBe(
      "The input of this node is not written field by field: change it in the Code view.",
    );
  });
});

describe("withTypedNodeCalls", () => {
  const typed = (text: string) =>
    withTypedNodeCalls([EXTENSIONS, NODE, { path: PATH, text }])[0]?.text;

  it("turns the calls by two names into the functions, with their import, and nothing else", () => {
    expect(typed(workflowWith(old('{ password: "secret", cost: 2 }'), OLD_IMPORT))).toBe(
      workflowWith('return BasicAuth.hashPassword({ password: "secret", cost: 2 });'),
    );
  });

  it("changes nothing the second time", () => {
    const once = typed(workflowWith(old('{ password: "" }'), OLD_IMPORT))!;
    expect(typed(once)).toBeUndefined();
  });

  it("keeps the calls whose names or input it cannot check", () => {
    for (const call of [
      old("{}"),
      old('{ password: "", salt: "" }'),
      old("{ ...input }"),
      old("input"),
      'return runExtensionNode("neithly-com--basic-auth", "gone", { password: "" });',
      'return runExtensionNode(extension, "hash-password", { password: "" });',
      'return runExtensionNode("neithly-com--basic-auth", /* why */ "hash-password", { password: "" });',
    ]) {
      expect(typed(workflowWith(call, OLD_IMPORT)), call).toBeUndefined();
    }
  });

  it("keeps both imports when a call stays", () => {
    const text = typed(
      workflowWith(`if (input) ${old("input")}\n    ${old('{ password: "" }')}`, OLD_IMPORT),
    );
    expect(text).toContain('import { BasicAuth, runExtensionNode } from "#src/extensions";');
    expect(text).toContain('return BasicAuth.hashPassword({ password: "" });');
    expect(text).toContain(old("input"));
  });

  it("keeps a file that has something else of the name", () => {
    const call = old('{ password: "" }');
    for (const text of [
      workflowWith(call, `${OLD_IMPORT}\n\nconst BasicAuth = 1;`),
      workflowWith(`const BasicAuth = 1;\n    ${call}`, OLD_IMPORT),
      workflowWith(
        call,
        `${OLD_IMPORT}\nimport { BasicAuth } from "#src/users/basic-auth.function";`,
      ),
    ]) {
      expect(typed(text)).toBeUndefined();
    }
  });
});
