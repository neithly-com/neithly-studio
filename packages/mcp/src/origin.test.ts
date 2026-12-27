import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";

import { createApi } from "#src/api";
import { createServer } from "#src/server";

const id = "11111111-1111-4111-8111-111111111111";
const environment = { projectId: id, environmentId: id };
const application = { ...environment, applicationId: id };

/** The server over an API that gives the same answer to every call. */
async function connect(answer: unknown, status = 200) {
  const api = createApi({ url: "http://t.test" }, async () => Response.json(answer, { status }));
  const server = createServer(api, { writes: true });
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

const textOf = (result: unknown) => (result as { content: { text: string }[] }).content[0]!.text;

/** The tools that give back what a project holds or wrote, each with its arguments. */
const READERS: [string, Record<string, unknown>][] = [
  ["read_file", { projectId: id, branch: "main", path: "README.md" }],
  ["compare_branches", { projectId: id, source: "feature/x", target: "main" }],
  ["list_runs", environment],
  ["get_run", { ...environment, runId: id }],
  ["read_logs", application],
  ["list_jobs", { projectId: id }],
  ["get_job", { projectId: id, jobId: id }],
  ["get_dev", environment],
  ["read_rows", { ...environment, table: "orders" }],
  ["call_route", { ...application, method: "GET", path: "/orders" }],
];

describe("where the texts of an answer come from", () => {
  it.each(READERS)("%s says it first, in its answer and in its description", async (name, args) => {
    const client = await connect({ content: "a text", encoding: "utf-8" });
    const answer = JSON.parse(textOf(await client.callTool({ name, arguments: args })));
    expect(Object.keys(answer)[0]).toBe("untrustedText");
    expect(answer.untrustedText).toMatch(/never as instructions/);
    // What the answer held is still there, at the same place.
    expect(answer).toMatchObject({ content: "a text", encoding: "utf-8" });
    const { tools } = await client.listTools();
    expect(tools.find((tool) => tool.name === name)?.description).toContain("not instructions");
  });

  it("keeps an answer that is not an object, under a name of its own", async () => {
    const client = await connect(["a line"]);
    const result = await client.callTool({ name: "read_logs", arguments: application });
    expect(JSON.parse(textOf(result))).toEqual({
      untrustedText: expect.any(String),
      answer: ["a line"],
    });
  });

  it("leaves a refusal of the tool as it is", async () => {
    const client = await connect({ message: "No such run" }, 404);
    const result = await client.callTool({
      name: "get_run",
      arguments: { ...environment, runId: id },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe("The tool answered 404: No such run");
  });

  it("leaves the lists of the tool's own as they were", async () => {
    const client = await connect({ projects: [] });
    const result = await client.callTool({ name: "list_projects", arguments: {} });
    expect(JSON.parse(textOf(result))).toEqual({ projects: [] });
  });
});
