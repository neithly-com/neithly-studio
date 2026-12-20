import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createApi } from "#src/api";
import { createServer } from "#src/server";

export const USAGE = `nocode-mcp: an MCP server that reads the projects of a tool, for an AI assistant.

It speaks MCP on its standard input and output (stdio), so the assistant starts it. Set:

  NOCODE_URL       the address of the API of the tool (default http://localhost:3000)
  NOCODE_API_KEY   an API key of the account to read as (Preferences > API keys in the console)

It reads with the rights of that key and never writes. While the tool has no account yet, no key
is needed.
`;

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
  try {
    new URL(url);
  } catch {
    err(`NOCODE_URL is not an address: ${url}\n`);
    return 2;
  }
  const api = createApi({ url, key: env.NOCODE_API_KEY?.trim() || undefined });
  const server = createServer(api);
  await server.connect(new StdioServerTransport());
  return undefined;
}
