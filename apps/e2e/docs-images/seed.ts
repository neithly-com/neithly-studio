/**
 * Makes the example project on a tool with no account yet: `node docs-images/seed.ts`, with the
 * API running and `pnpm --filter @repo/mcp build` done. It goes through the MCP server, so the
 * project is written as the tool writes it, and follows what the tool generates.
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

import { ACCOUNT, API, PROJECT } from "#docs-images/config";

async function post(path: string, body: object, cookie = ""): Promise<Response> {
  const response = await fetch(API + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin: API, cookie },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${path}: ${response.status} ${await response.text()}`);
  }
  return response;
}

const session = await post("/session/first-account", ACCOUNT);
const cookie = session.headers
  .getSetCookie()
  .map((value) => value.split(";")[0])
  .join("; ");
const created = await post("/account/api-keys", { name: "docs" }, cookie);
const { key } = (await created.json()) as { key: string };

const server = spawn("node", ["../../packages/mcp/dist/neithly-studio-mcp.js"], {
  env: {
    PATH: process.env.PATH,
    NEITHLY_STUDIO_URL: API,
    NEITHLY_STUDIO_API_KEY: key,
    NEITHLY_STUDIO_ALLOW_WRITES: "true",
  },
  stdio: ["pipe", "pipe", "inherit"],
});

type Answer = { id: number; result?: { content?: { text: string }[]; isError?: boolean } };
const waiting = new Map<number, (answer: Answer) => void>();
createInterface({ input: server.stdout }).on("line", (line) => {
  const answer = JSON.parse(line) as Answer;
  waiting.get(answer.id)?.(answer);
});

let last = 0;
const send = (message: object) =>
  server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
function request(method: string, params: object): Promise<Answer> {
  const id = ++last;
  send({ id, method, params });
  return new Promise((resolve) => waiting.set(id, resolve));
}

async function call(name: string, args: object): Promise<string> {
  const { result } = await request("tools/call", { name, arguments: args });
  const text = result?.content?.map((part) => part.text).join("\n") ?? "";
  if (!result || result.isError) {
    throw new Error(`${name}: ${text}`);
  }
  return text;
}

await request("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "docs-images", version: "1" },
});
send({ method: "notifications/initialized" });

const project = JSON.parse(
  await call("create_project", {
    ...PROJECT,
    applications: [{ slug: "api", name: "API", type: "api" }],
  }),
) as { id: string };
const on = { projectId: project.id, branch: "dev" };
const orders = "apps/api/src/orders";
const source = (file: string) => readFileSync(`docs-images/project/${file}.txt`, "utf8");

await call("create_table", {
  ...on,
  name: "orders",
  columns: [
    { name: "customer_email", type: "string" },
    { name: "total", type: "decimal" },
    { name: "status", type: "enum", values: ["pending", "paid", "invoiced"], default: "pending" },
  ],
});
await call("create_function", { ...on, folder: orders, slug: "send-invoice" });
await call("create_workflow", {
  ...on,
  folder: orders,
  name: "Confirm order",
  trigger: { type: "http", method: "POST", path: "/orders/:id/confirm", access: "key" },
});
await call("write_file", {
  ...on,
  path: `${orders}/functions/send-invoice.function.ts`,
  content: source("send-invoice.function.ts"),
});
await call("write_file", {
  ...on,
  path: `${orders}/confirm-order.workflow.ts`,
  content: source("confirm-order.workflow.ts"),
});
await call("commit_changes", { ...on, message: "feat: confirm an order and send its invoice" });
server.kill();
console.log(`${PROJECT.name} is ready`);
