import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createApi } from "#src/api";
import { createServer } from "#src/server";

export const USAGE = `nocode-mcp: an MCP server that reads the projects of a tool, for an AI assistant.

It speaks MCP on its standard input and output (stdio), so the assistant starts it. Set:

  NOCODE_URL       the address of the API of the tool (default http://localhost:3000)
  NOCODE_EMAIL     the e-mail of the account to read as, with NOCODE_PASSWORD
  NOCODE_SESSION   or the token of a session of that account, instead of the two above
  NOCODE_ALLOW_WRITES  "true" to give the assistant the tools that act (default: read only)

It reads with the rights of that account. It writes only if NOCODE_ALLOW_WRITES=true: then the
assistant also gets the tools that cancel, pause, resume, retry and relaunch a run and cut a
workflow, which the tool allows to the roles Developer and Admin. While the tool has no account yet,
none is needed.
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
  const api = createApi({
    url,
    session: env.NOCODE_SESSION?.trim() || undefined,
    email: env.NOCODE_EMAIL?.trim() || undefined,
    password: env.NOCODE_PASSWORD || undefined,
  });
  const server = createServer(api, { writes: env.NOCODE_ALLOW_WRITES === "true" });
  await server.connect(new StdioServerTransport());
  return undefined;
}
