import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createApi } from "#src/api";
import { createServer } from "#src/server";

export const USAGE = `neithly-studio-mcp: an MCP server that reads the projects of a tool, for an AI assistant.

It speaks MCP on its standard input and output (stdio), so the assistant starts it. Set:

  NEITHLY_STUDIO_URL       the address of the API of the tool (default http://localhost:3000)
  NEITHLY_STUDIO_API_KEY   an API key of the account to act as (Account > API keys in the console)
  NEITHLY_STUDIO_HEADERS   headers sent with every call, a JSON object, for a proxy in front of the tool
                   (Cloudflare Access: CF-Access-Client-Id and CF-Access-Client-Secret)
  NEITHLY_STUDIO_ALLOW_WRITES  "true" to give the assistant the tools that act (default: read only)

It acts with the rights of that key. It writes only if NEITHLY_STUDIO_ALLOW_WRITES=true: then the
assistant also gets the tools that create, write, check, deploy to Dev and try, and those that
act on runs and workflows, which the tool allows to the roles Developer and Admin (a read only key cannot). The tool
answers nothing until its first account exists: make it in the console, then a key.
`;

/** The headers `NEITHLY_STUDIO_HEADERS` gives: undefined when unset, null when it cannot be sent. */
export function headersFrom(value: string | undefined) {
  if (!value?.trim()) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const headers = parsed as Record<string, unknown>;
    if (!Object.values(headers).every((item) => typeof item === "string")) return null;
    // Refuses a name or a value HTTP cannot carry; lower cases the names, so that a header of
    // the server is replaced and not sent twice.
    return Object.fromEntries(new Headers(headers as Record<string, string>));
  } catch {
    return null;
  }
}

/** A setting of the server, under its name or the one it had before the rename. */
export function setting(env: Readonly<Record<string, string | undefined>>, name: string) {
  const OLD_name = `NOCODE_${name}`;
  return env[`NEITHLY_STUDIO_${name}`] ?? env[OLD_name];
}

/** The server on stdio, from the environment of the process. Returns when the client closes it. */
export async function run(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  err: (text: string) => void,
) {
  if (argv.includes("--help") || argv.includes("-h")) {
    err(USAGE);
    return 0;
  }
  const url = setting(env, "URL")?.trim() || "http://localhost:3000";
  if (!URL.canParse(url)) {
    err(`NEITHLY_STUDIO_URL is not an address: ${url}\n`);
    return 2;
  }
  const headers = headersFrom(setting(env, "HEADERS"));
  if (headers === null) {
    // Never the value: it holds secrets.
    err("NEITHLY_STUDIO_HEADERS is not a JSON object of header names and texts\n");
    return 2;
  }
  const api = createApi({ url, key: setting(env, "API_KEY")?.trim() || undefined, headers });
  const server = createServer(api, { writes: setting(env, "ALLOW_WRITES") === "true" });
  await server.connect(new StdioServerTransport());
  return undefined;
}
