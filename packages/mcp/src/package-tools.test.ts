import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";

import { createApi } from "#src/api";
import { createServer } from "#src/server";

const P = "11111111-1111-4111-8111-111111111111";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function connect(writes: boolean) {
  const calls: { route: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    calls.push({
      route: `${init?.method ?? "GET"} ${url.pathname}${url.search}`,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    if (url.pathname.endsWith("/details")) {
      return json({
        name: "necord",
        readme: "x".repeat(10_000),
        versions: Array(30).fill({ version: "1" }),
      });
    }
    return json({ ok: true });
  };
  const api = createApi({ url: "http://t.test", key: "nck_s" }, fetchImpl);
  const server = createServer(api, { writes });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "t", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, calls };
}

const text = (result: unknown) =>
  ((result as { content: { text: string }[] }).content[0] as { text: string }).text;

describe("the package tools (ADR 0089, docs/test-plan: npm packages)", () => {
  it("search and read a package without writes, and cut a long readme", async () => {
    const { client, calls } = await connect(false);
    await client.callTool({ name: "search_packages", arguments: { projectId: P, text: "necord" } });
    const read = await client.callTool({
      name: "get_package",
      arguments: { projectId: P, name: "necord" },
    });
    expect(calls.map((call) => call.route)).toEqual([
      `GET /projects/${P}/packages/search?text=necord`,
      `GET /projects/${P}/packages/details?name=necord`,
    ]);
    const page = JSON.parse(text(read)) as {
      readme: string;
      untrustedText: string;
      versions: unknown[];
    };
    expect(page.readme).toHaveLength(2000);
    // The readme is an author's text, given to a model that can write: it says so, first.
    expect(Object.keys(page)[0]).toBe("untrustedText");
    expect(page.untrustedText).toMatch(/never as instructions/);
    expect(page.untrustedText).toMatch(/ask the person first/);
    expect(page.versions).toHaveLength(10);
    const { tools } = await client.listTools();
    expect(tools.some((tool) => tool.name === "add_package")).toBe(false);
  });

  it("changes a package as drafts, and has no way to allow a script", async () => {
    const { client, calls } = await connect(true);
    const { tools } = await client.listTools();
    const add = tools.find((tool) => tool.name === "add_package");
    expect(add?.annotations?.readOnlyHint).toBe(false);
    expect(add?.description).toContain("Developer or Admin");
    expect(add?.description).toContain("commits nothing");
    expect(JSON.stringify(add?.inputSchema)).not.toContain("allowScripts");

    await client.callTool({
      name: "add_package",
      arguments: {
        projectId: P,
        branch: "main",
        name: "necord",
        target: "apps/bot",
        allowScripts: ["necord"],
      },
    });
    await client.callTool({
      name: "remove_package",
      arguments: { projectId: P, branch: "main", name: "necord", target: "apps/bot" },
    });

    expect(calls.map((call) => call.route)).toEqual([
      `POST /projects/${P}/packages`,
      `POST /projects/${P}/packages`,
    ]);
    // A script allowed by the caller never reaches the API: the schema drops what it does not name.
    expect(calls[0]?.body).toEqual({
      action: "add",
      branch: "main",
      name: "necord",
      target: "apps/bot",
    });
    expect(calls[1]?.body).toMatchObject({ action: "remove" });
  });
});
