import { describe, expect, it } from "vitest";

import { indexProject } from "./index";

// What a `transaction(…)` block is told of the steps whose code is in another file (ADR 0062).

const APP = "apps/api/src";

const FUNCTION = {
  path: `${APP}/billing/invoices.function.ts`,
  text: `import { Step, WorkflowFunction } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";

import { BasicAuth } from "#src/extensions";

@WorkflowFunction({ slug: "invoices" })
export class Invoices {
  @Step()
  async send(id: string) {
    return httpRequest({ method: "POST", url: "https://bank.example/invoices" });
  }

  @Step({ attempts: 3 })
  async count(id: string) {
    return id.length;
  }

  @Step()
  async sign(id: string) {
    return BasicAuth.sendCode({ to: id });
  }

  @Step()
  async keep(id: string) {
    return BasicAuth.hashPassword({ password: id });
  }
}
`,
};

const node = (slug: string, body: string) => ({
  path: `packages/neithly-com--basic-auth/src/${slug}.node.ts`,
  text: `import { defineNode } from "@repo/extension-sdk";

export default defineNode({
  name: "${slug}",
  input: z.object({ to: z.string() }),
  async run(input) {
    ${body}
  },
});
`,
});

const EXTENSIONS = {
  path: `${APP}/extensions.ts`,
  text: `import hashPassword from "@repo/neithly-com--basic-auth/src/hash-password.node";
import sendCode from "@repo/neithly-com--basic-auth/src/send-code.node";

export const BasicAuth = nodeCalls(EXTENSIONS, "neithly-com--basic-auth", {
  hashPassword: hashPassword,
  sendCode: sendCode,
});
`,
};

const workflow = (block: string) => ({
  path: `${APP}/billing/close.workflow.ts`,
  text: `import { Step, transaction, Workflow } from "@repo/workflow";

import { Invoices } from "#src/billing/invoices.function";
import { BasicAuth, runExtensionNode } from "#src/extensions";

@Workflow({ slug: "close", version: 1, trigger: { type: "manual" } })
export class CloseWorkflow {
  constructor(private readonly invoices: Invoices) {}

  async run(input: { id: string }) {
    await transaction("save", async () => {
${block}
    });
  }

  @Step()
  async code(id: string) {
    return BasicAuth.sendCode({ to: id });
  }

  @Step()
  async hash(id: string) {
    return BasicAuth.hashPassword({ password: id });
  }

  @Step()
  async typed(id: string) {
    return runExtensionNode("neithly-com--basic-auth", "send-code", { to: id });
  }
}
`,
});

const saidOf = (block: string) =>
  indexProject([
    FUNCTION,
    EXTENSIONS,
    node("send-code", `await fetch("https://mail.example");`),
    node("hash-password", "return input.to;"),
    workflow(block),
  ])
    .problems.filter(({ code }) => code.endsWith("-in-transaction"))
    .map(({ code, message }) => [code, /(?:step |^)([\w.]+)/i.exec(message)?.[1], message]);

const codesOf = (block: string) => saidOf(block).map(([code]) => code);

describe("a transaction block that calls code of another file", () => {
  it("is told of an HTTP call in a step of a function", () => {
    expect(codesOf("await this.invoices.send(input.id);")).toEqual(["http-in-transaction"]);
    expect(saidOf("await this.invoices.send(input.id);")[0]?.[2]).toContain("invoices.send");
  });

  it("is told of the attempts of a step of a function", () => {
    expect(codesOf("await this.invoices.count(input.id);")).toEqual(["attempts-in-transaction"]);
  });

  it("is told of a node that calls a service, from a step of the file or of a function", () => {
    for (const block of [
      "await this.code(input.id);",
      "await this.typed(input.id);",
      "await this.invoices.sign(input.id);",
    ]) {
      expect(codesOf(block), block).toEqual(["http-in-transaction"]);
    }
  });

  it("says nothing of a node or a step that stays inside", () => {
    expect(codesOf("await this.hash(input.id);")).toEqual([]);
    expect(codesOf("await this.invoices.keep(input.id);")).toEqual([]);
  });
});
