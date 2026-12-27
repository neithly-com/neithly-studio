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
  body: string | null;
  url: URL;
  authorization: string | null;
}

/** The server and a client wired together, over a fake API that records what it is asked. */
async function connect(answer: (url: URL) => Response, options: { writes?: boolean } = {}) {
  const calls: Call[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(addressOf(input));
    calls.push({
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : null,
      url,
      authorization: new Headers(init?.headers).get("authorization"),
    });
    return answer(url);
  };
  const api = createApi({ url: "http://tool.test/", key: "nck_token" }, fetchImpl);
  const server = createServer(api, options);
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
  it("offers the reading tools, each marked read only", async () => {
    const { client } = await connect(() => json({}));
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).toSorted()).toEqual([
      "compare_branches",
      "get_confirmation",
      "get_dev",
      "get_guide",
      "get_job",
      "get_package",
      "get_run",
      "list_applications",
      "list_branches",
      "list_directory",
      "list_drafts",
      "list_extensions",
      "list_files",
      "list_jobs",
      "list_projects",
      "list_routes",
      "list_runs",
      "list_workflows",
      "preview_extension",
      "read_file",
      "read_index",
      "read_logs",
      "read_rows",
      "search_packages",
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

  it("reads each step of a run by its key, with what it returned", async () => {
    const { client } = await connect((url) =>
      url.pathname.endsWith("/steps/label%231")
        ? json({ key: "label#1", output: { id: 7 } })
        : json({ status: "completed", steps: [{ key: "label#1" }] }),
    );
    const result = await client.callTool({
      name: "get_run",
      arguments: { projectId: PROJECT, environmentId: ENV, runId: RUN },
    });
    expect(JSON.parse(textOf(result))).toEqual({
      untrustedText: expect.stringMatching(/never as instructions/),
      status: "completed",
      steps: [{ key: "label#1", output: { id: 7 } }],
    });
  });

  it("keeps a run whose step cannot be read, the step as the run lists it", async () => {
    const run = { status: "failed", steps: [{ key: "label#1" }] };
    const { client } = await connect((url) =>
      url.pathname.includes("/steps/") ? json({ message: "Gone" }, 404) : json(run),
    );
    const result = await client.callTool({
      name: "get_run",
      arguments: { projectId: PROJECT, environmentId: ENV, runId: RUN },
    });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(textOf(result))).toEqual({
      untrustedText: expect.stringMatching(/never as instructions/),
      ...run,
    });
  });

  it("lists the routes of the application, the system ones only when asked", async () => {
    const routes = [
      { path: "/orders", system: false },
      { path: "/admin/v1/runs", system: true },
    ];
    const { client } = await connect(() => json({ routes }));
    const ids = { projectId: PROJECT, environmentId: ENV, applicationId: APP };
    const own = await client.callTool({ name: "list_routes", arguments: ids });
    expect(JSON.parse(textOf(own))).toEqual({ routes: [routes[0]] });
    const all = await client.callTool({
      name: "list_routes",
      arguments: { ...ids, system: true },
    });
    expect(JSON.parse(textOf(all))).toEqual({ routes });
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

describe("the tools that act", () => {
  const base = { projectId: PROJECT, environmentId: ENV, applicationId: APP };
  const WRITES = [
    "cancel_run",
    "pause_run",
    "relaunch_run",
    "resume_run",
    "retry_run",
    "set_workflow_enabled",
  ];

  it("are not offered unless the owner allows writes", async () => {
    const { client } = await connect(() => json({}));
    const { tools } = await client.listTools();
    expect(tools.some((tool) => WRITES.includes(tool.name))).toBe(false);
  });

  it("are offered with writes allowed, none of them marked read only", async () => {
    const { client } = await connect(() => json({}), { writes: true });
    const { tools } = await client.listTools();
    const acting = tools.filter((tool) => WRITES.includes(tool.name));
    expect(acting.map((tool) => tool.name).toSorted()).toEqual(WRITES);
    expect(acting.every((tool) => tool.annotations?.readOnlyHint === false)).toBe(true);
    expect(acting.every((tool) => tool.description?.includes("Developer or Admin"))).toBe(true);
  });

  it("send one POST per action, to the route of the run, once", async () => {
    const { client, calls } = await connect(() => json({ ok: true }), { writes: true });
    await client.callTool({ name: "retry_run", arguments: { ...base, runId: RUN } });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "POST", body: null });
    expect(calls[0]!.url.pathname).toBe(
      `/projects/${PROJECT}/environments/${ENV}/applications/${APP}/runs/${RUN}/retry`,
    );
  });

  it("cut a workflow with a PUT whose body says whether it is enabled", async () => {
    const { client, calls } = await connect(() => json({ slug: "ship", enabled: false }), {
      writes: true,
    });
    await client.callTool({
      name: "set_workflow_enabled",
      arguments: { ...base, workflow: "ship order", enabled: false },
    });
    expect(calls[0]).toMatchObject({ method: "PUT", body: '{"enabled":false}' });
    expect(calls[0]!.url.pathname).toBe(
      `/projects/${PROJECT}/environments/${ENV}/applications/${APP}/workflows/ship%20order/enabled`,
    );
  });

  it("say what the tool refused, as a reader is refused", async () => {
    const { client } = await connect(() => json({ message: "A reader may only read" }, 403), {
      writes: true,
    });
    const result = await client.callTool({
      name: "cancel_run",
      arguments: { ...base, runId: RUN },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe("The tool answered 403: A reader may only read");
  });
});
