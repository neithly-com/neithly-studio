import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";

import { createApi } from "#src/api";
import { createServer } from "#src/server";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const ENV = "22222222-2222-4222-8222-222222222222";
const APP = "33333333-3333-4333-8333-333333333333";
const RUN = "44444444-4444-4444-8444-444444444444";

const addressOf = (input: Parameters<typeof fetch>[0]) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

interface Call {
  method: string;
  url: URL;
  authorization: string | null;
}

/** The server and a client wired together, over a fake API that records what it is asked. */
async function connect(answer: (url: URL) => Response) {
  const calls: Call[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(addressOf(input));
    calls.push({
      method: init?.method ?? "GET",
      url,
      authorization: new Headers(init?.headers).get("authorization"),
    });
    return answer(url);
  };
  const api = createApi({ url: "http://tool.test/", key: "nck_token" }, fetchImpl);
  const server = createServer(api);
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const textOf = (result: Awaited<ReturnType<Client["callTool"]>>) =>
  (result.content as { text: string }[])[0]!.text;

describe("the tools", () => {
  it("offers the seven reading tools, each marked read only", async () => {
    const { client } = await connect(() => json({}));
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).toSorted()).toEqual([
      "get_run",
      "list_applications",
      "list_projects",
      "list_routes",
      "list_runs",
      "list_workflows",
      "read_logs",
    ]);
    expect(tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
  });

  it("lists the projects with the session of the account, by GET", async () => {
    const { client, calls } = await connect(() => json({ projects: [{ name: "Shop" }] }));
    const result = await client.callTool({ name: "list_projects", arguments: {} });
    expect(JSON.parse(textOf(result))).toEqual({ projects: [{ name: "Shop" }] });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "GET", authorization: "Bearer nck_token" });
    expect(calls[0]!.url.pathname).toBe("/projects");
  });

  it("reads the runs of an environment, with its filters and without the unset ones", async () => {
    const { client, calls } = await connect(() => json({ runs: [] }));
    await client.callTool({
      name: "list_runs",
      arguments: { projectId: PROJECT, environmentId: ENV, status: "failed", limit: 5 },
    });
    const url = calls[0]!.url;
    expect(url.pathname).toBe(`/projects/${PROJECT}/environments/${ENV}/runs`);
    expect([...url.searchParams]).toEqual([
      ["status", "failed"],
      ["limit", "5"],
    ]);
  });

  it("reads a run, the workflows, the applications, the routes and the logs by their routes", async () => {
    const { client, calls } = await connect(() => json({}));
    const base = { projectId: PROJECT, environmentId: ENV };
    await client.callTool({ name: "get_run", arguments: { ...base, runId: RUN } });
    await client.callTool({ name: "list_workflows", arguments: base });
    await client.callTool({ name: "list_applications", arguments: { projectId: PROJECT } });
    await client.callTool({ name: "list_routes", arguments: { ...base, applicationId: APP } });
    await client.callTool({
      name: "read_logs",
      arguments: { ...base, applicationId: APP, level: "error", runId: RUN },
    });
    const env = `/projects/${PROJECT}/environments/${ENV}`;
    expect(calls.map((call) => call.url.pathname)).toEqual([
      `${env}/runs/${RUN}`,
      `${env}/workflows`,
      `/projects/${PROJECT}/applications`,
      `${env}/applications/${APP}/routes`,
      `${env}/applications/${APP}/logs`,
    ]);
    expect(calls[4]!.url.searchParams.get("level")).toBe("error");
    expect(calls[4]!.url.searchParams.get("runId")).toBe(RUN);
    expect(calls.every((call) => call.method === "GET")).toBe(true);
  });

  it("refuses an id that is not one, before any call", async () => {
    const { client, calls } = await connect(() => json({}));
    const result = await client.callTool({
      name: "get_run",
      arguments: { projectId: "../../session", environmentId: ENV, runId: RUN },
    });
    expect(result.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it("tells the assistant what the tool refused, as an error of the call", async () => {
    const { client } = await connect(() => json({ message: "No such project" }, 404));
    const result = await client.callTool({
      name: "list_applications",
      arguments: { projectId: PROJECT },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe("The tool answered 404: No such project");
  });
});
