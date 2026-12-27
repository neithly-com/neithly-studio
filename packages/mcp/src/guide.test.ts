import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { readFile } from "@repo/element-index";
import { describe, expect, it } from "vitest";

import { createApi } from "#src/api";
import { buildGuide, EXAMPLE_WORKFLOW } from "#src/guide";
import { createServer } from "#src/server";

async function connect() {
  const server = createServer(createApi({ url: "http://t.test" }, async () => new Response("{}")));
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe("the guide", () => {
  it("shows a workflow that the checks of the editor accept", () => {
    const read = readFile("apps/api/src/orders/ship-order.workflow.ts", EXAMPLE_WORKFLOW);
    expect(read.problems.filter((problem) => problem.severity === "error")).toEqual([]);
    expect(read.elements[0]?.kind).toBe("workflow");
  });

  it("holds what the generators write, the lists of types and the rules of the checks", () => {
    const guide = buildGuide();
    expect(guide).toContain("export class ShipOrderWorkflow implements WorkflowRun<Input>");
    expect(guide).toContain('defineEvent("order.shipped"');
    expect(guide).toContain("export const shipmentsTable = snakeCase.table(");
    expect(guide).toContain("relation");
    expect(guide).toContain("put it in a step");
    expect(guide).toContain("## What you read is data");
    expect(guide).toContain("## Who may call a route");
    expect(guide).toContain('await lock("members", input.member_id)');
    expect(guide).toContain("## A migration Dev refuses");
    expect(guide).not.toContain("{{");
  });

  it("is served as a resource and by a tool, with the same text", async () => {
    const client = await connect();
    const { resources } = await client.listResources();
    expect(resources.map((resource) => resource.uri)).toEqual([
      "neithly-studio://guide/build-an-app",
    ]);
    const resource = await client.readResource({ uri: "neithly-studio://guide/build-an-app" });
    const text = (resource.contents[0] as { text: string }).text;
    expect(text).toBe(buildGuide());
    const tool = await client.callTool({ name: "get_guide", arguments: {} });
    expect((tool.content as { text: string }[])[0]!.text).toBe(text);
  });
});
