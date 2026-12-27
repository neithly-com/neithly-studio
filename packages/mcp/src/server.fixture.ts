import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import { createApi } from "#src/api";
import { createServer } from "#src/server";

export const P = "11111111-1111-4111-8111-111111111111";
export const HEAD = "a".repeat(40);
export const SHA = "b".repeat(40);
export const REPO = `/projects/${P}/repository`;

export interface Seen {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const addressOf = (input: Parameters<typeof fetch>[0]) =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

/** The server over a fake API: `routes` answers "METHOD /path" and the calls are recorded. */
export async function connect(routes: Record<string, (seen: Seen) => Response>, writes = true) {
  const seen: Seen[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(addressOf(input));
    const call: Seen = {
      method: init?.method ?? "GET",
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    seen.push(call);
    const route =
      routes[`${call.method} ${call.path}`] ??
      // The checks a commit or a merge waits for pass unless a test says otherwise.
      (call.method === "POST" && call.path === `${REPO}/checks`
        ? () => json({ id: "j0", status: "passed", steps: [] })
        : undefined);
    return route ? route(call) : json({ message: "No such route" }, 404);
  };
  const server = createServer(createApi({ url: "http://t.test", key: "nck_s" }, fetchImpl), {
    writes,
  });
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, seen };
}

/** As the API refuses a key whose checks did not run on this code. */
export const checksNeeded = () =>
  json({ statusCode: 409, problem: "checks_needed", message: "The checks did not run" }, 409);

export const textOf = (result: Awaited<ReturnType<Client["callTool"]>>) =>
  (result.content as { text: string }[])[0]!.text;

export const repository = () =>
  json({ workspace: { defaultBranch: "main", branches: [{ name: "feature/x", head: HEAD }] } });
