import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";

import { createApi } from "#src/api";
import { headersFrom, run } from "#src/main";
import { createServer } from "#src/server";

const P = "11111111-1111-4111-8111-111111111111";
const E = "22222222-2222-4222-8222-222222222222";
const A = "33333333-3333-4333-8333-333333333333";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const addressOf = (input: Parameters<typeof fetch>[0]) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

async function connect(writes = true, repositoryStatus = 201) {
  const calls: { route: string; body: unknown; headers: Headers }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(addressOf(input));
    const route = `${init?.method ?? "GET"} ${url.pathname}${url.search}`;
    calls.push({
      route,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      headers: new Headers(init?.headers),
    });
    if (route === "POST /projects") return json({ id: P }, 201);
    if (route === `PUT /projects/${P}/repository`) {
      return json({ message: "No executor" }, repositoryStatus);
    }
    return json({});
  };
  const api = createApi(
    {
      url: "http://t.test",
      key: "nck_s",
      headers: { "cf-access-client-id": "abc", authorization: "Bearer other" },
    },
    fetchImpl,
  );
  const server = createServer(api, { writes });
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, calls };
}

const textOf = (result: Awaited<ReturnType<Client["callTool"]>>) =>
  (result.content as { text: string }[])[0]!.text;

const project = { name: "Desk", applications: [{ slug: "api", name: "API", type: "api" }] };
const dev = { projectId: P, environmentId: E };

describe("the tools that create, check and try", () => {
  it("are not offered without writes", async () => {
    const { client } = await connect(false);
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    for (const name of [
      "create_project",
      "create_application",
      "run_checks",
      "run_tests",
      "deploy_dev",
      "call_route",
      "send_event",
    ]) {
      expect(names).not.toContain(name);
    }
  });

  it("say that a route or an event may destroy data, so that a client asks", async () => {
    const { client } = await connect();
    const marked = (await client.listTools()).tools
      .filter((tool) => tool.annotations?.destructiveHint === true)
      .map((tool) => tool.name);
    expect(marked.toSorted()).toEqual(["call_route", "deploy_dev", "send_event"]);
  });

  it("make a project with its applications, then its repository", async () => {
    const { client, calls } = await connect();
    await client.callTool({ name: "create_project", arguments: project });
    expect(calls.map((call) => [call.route, call.body])).toEqual([
      ["POST /projects", project],
      [`PUT /projects/${P}/repository`, { start: "empty" }],
    ]);
  });

  it("say which project exists when its repository cannot be made", async () => {
    const { client } = await connect(true, 503);
    const result = await client.callTool({ name: "create_project", arguments: project });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(P);
  });

  it("reach the checks, Dev, its test mode and the rows by their routes", async () => {
    const { client, calls } = await connect();
    const app = { ...dev, applicationId: A };
    for (const [name, args] of [
      ["run_checks", { projectId: P, branch: "main", drafts: true }],
      ["deploy_dev", dev],
      ["call_route", { ...app, method: "GET", path: "/orders" }],
      ["send_event", { ...app, event: "order.paid" }],
      ["read_rows", { ...dev, table: "orders", limit: 5 }],
    ] as const) {
      await client.callTool({ name, arguments: args });
    }
    const env = `/projects/${P}/environments/${E}`;
    expect(calls.map((call) => call.route)).toEqual([
      `POST /projects/${P}/repository/checks`,
      `POST ${env}/dev/deploy`,
      `POST ${env}/applications/${A}/test/request`,
      `POST ${env}/applications/${A}/test/events`,
      `GET ${env}/tables/orders/rows?limit=5`,
    ]);
    expect(calls[3]!.body).toEqual({ event: "order.paid", payload: {} });
  });

  it("send the headers of the proxy, never in place of the key", async () => {
    const { client, calls } = await connect();
    await client.callTool({ name: "get_dev", arguments: dev });
    expect(calls[0]!.headers.get("cf-access-client-id")).toBe("abc");
    expect(calls[0]!.headers.get("authorization")).toBe("Bearer nck_s");
  });

  it("lower cases the names of NEITHLY_STUDIO_HEADERS, so that one of the server replaces them", () => {
    expect(headersFrom('{"Authorization":"x","CF-Access-Client-Id":"abc"}')).toEqual({
      authorization: "x",
      "cf-access-client-id": "abc",
    });
  });

  it.each(["not json s3cret", '["s3cret"]', '{"a":1,"b":"s3cret"}', '{"bad name":"s3cret"}'])(
    "refuses NEITHLY_STUDIO_HEADERS %s without printing it",
    async (value) => {
      let printed = "";
      const code = await run([], { NEITHLY_STUDIO_HEADERS: value }, (text) => {
        printed += text;
      });
      expect(code).toBe(2);
      expect(printed).toContain("NEITHLY_STUDIO_HEADERS");
      expect(printed).not.toContain("s3cret");
    },
  );
});

describe("the tools that add an extension to a branch (ADR 0091)", () => {
  const add = {
    projectId: P,
    extensionId: "permissions",
    branch: "dev",
    apps: ["api"],
    use: { "auth.user@1": "neithly-com/basic-auth" },
  };

  it("preview reads, and add writes drafts with the choices, never allowing a declared conflict", async () => {
    const { client, calls } = await connect();
    await client.callTool({ name: "preview_extension", arguments: add });
    await client.callTool({ name: "add_extension", arguments: add });
    const sent = calls.filter(({ route }) => route.includes("/extensions/"));
    expect(sent.map(({ route }) => route)).toEqual([
      `POST /projects/${P}/extensions/permissions/preview`,
      `POST /projects/${P}/extensions/permissions`,
    ]);
    for (const { body } of sent) {
      expect(body).toEqual({
        branch: "dev",
        apps: ["api"],
        use: { "auth.user@1": "neithly-com/basic-auth" },
      });
    }
  });

  it("does not offer add_extension without writes, and keeps the readings", async () => {
    const { client } = await connect(false);
    const names = (await client.listTools()).tools.map(({ name }) => name);
    expect(names).not.toContain("add_extension");
    expect(names).toEqual(expect.arrayContaining(["list_extensions", "preview_extension"]));
    const added = await client.callTool({ name: "add_extension", arguments: add });
    expect(added.isError).toBe(true);
  });

  it("cannot be told to allow a declared conflict, nor to open for a person a route that comes closed", async () => {
    const { client, calls } = await connect();
    const accepted = {
      allowDeclared: true,
      openRoutes: { "alice--hello": { "GET /hello": "extension" } },
    };
    await client.callTool({ name: "add_extension", arguments: { ...add, ...accepted } });
    const sent = calls.find(({ route }) => route === `POST /projects/${P}/extensions/permissions`);
    expect(sent?.body).not.toHaveProperty("allowDeclared");
    expect(sent?.body).not.toHaveProperty("openRoutes");
  });
});
