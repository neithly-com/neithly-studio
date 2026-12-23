import { readFile } from "node:fs/promises";

import { PATHS, parsePasswd, services } from "#src/config";
import { addressOf } from "#src/reset-link";
import { run } from "#src/run";
import { completeSecrets } from "#src/secrets";

/**
 * `docker exec <tool> node /app/supervisor/src/reset-password.ts <email>`: the way back in for
 * the only admin who lost their password (ADR 0061). Whoever runs it already holds the server,
 * and with it the database. The link goes to their terminal, never to the log of the container.
 */
async function main() {
  const passwd = parsePasswd(await readFile("/etc/passwd", "utf8"));
  const user = (name: string) => {
    const account = passwd.get(name);
    if (!account) throw new Error(`The image has no user ${name}`);
    return account;
  };
  const users = {
    postgres: user("postgres"),
    valkey: user("valkey"),
    tool: user("neithly-studio"),
    caddy: user("caddy"),
  };
  // Read, never made: the running tool holds these.
  const { secrets } = completeSecrets(JSON.parse(await readFile(PATHS.secrets, "utf8")));
  const api = services({ secrets, env: process.env, users }).find(({ name }) => name === "api");
  if (!api) throw new Error("No service api");

  const { code, output } = await run("node", ["dist/reset-password.js", process.argv[2] ?? ""], {
    cwd: api.cwd,
    env: api.env,
    user: api.user,
  });
  const path = /^\/password-resets\/\S+$/m.exec(output)?.[0];
  if (code !== 0 || !path) throw new Error(output.trim() || `It ended with ${code}`);
  console.log(`Open this link within an hour, it works once:\n${addressOf(process.env, path)}`);
}

main().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exit(1);
});
