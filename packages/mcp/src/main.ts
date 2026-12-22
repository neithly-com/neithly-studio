import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createApi } from "#src/api";
import { createServer } from "#src/server";

export const USAGE = `nocode-mcp: an MCP server that reads the projects of a tool, for an AI assistant.

It speaks MCP on its standard input and output (stdio), so the assistant starts it. Set:

  NOCODE_URL       the address of the API of the tool (default http://localhost:3000)
  NOCODE_API_KEY   an API key of the account to act as (Preferences > API keys in the console)
  NOCODE_HEADERS   headers sent with every call, a JSON object, for a proxy in front of the tool
                   (Cloudflare Access: CF-Access-Client-Id and CF-Access-Client-Secret)
  NOCODE_ALLOW_WRITES  "true" to give the assistant the tools that act (default: read only)

It acts with the rights of that key. It writes only if NOCODE_ALLOW_WRITES=true: then the
assistant also gets the tools that create, write, check, deploy to Dev and try, and those that
act on runs and workflows, which the tool allows to the roles Developer and Admin (a read only key cannot). While
the tool has no account yet, no key is needed.
`;

/** The headers `NOCODE_HEADERS` gives: undefined when unset, null when it cannot be sent. */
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
  const url = env.NOCODE_URL?.trim() || "http://localhost:3000";
  if (!URL.canParse(url)) {
    err(`NOCODE_URL is not an address: ${url}\n`);
    return 2;
  }
  const headers = headersFrom(env.NOCODE_HEADERS);
  if (headers === null) {
    // Never the value: it holds secrets.
    err("NOCODE_HEADERS is not a JSON object of header names and texts\n");
    return 2;
  }
  const api = createApi({ url, key: env.NOCODE_API_KEY?.trim() || undefined, headers });
  const server = createServer(api, { writes: env.NOCODE_ALLOW_WRITES === "true" });
  await server.connect(new StdioServerTransport());
  return undefined;
}
