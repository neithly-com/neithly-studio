import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

/** The file that says where each environment of the project runs, at the root of the repository. */
export const CONFIG_FILE = "neithly-studio.json";
/** The name of the file before the rename: still read. */
export const OLD_CONFIG_FILE = "nocode.json";

const address = z.url({ protocol: /^https?$/ });
const slug = z.string().regex(/^[a-z][a-z0-9-]*$/);

/**
 * `neithly-studio.json`: for each environment, the address of each application of `apps/`. Addresses
 * only: the key of an environment never goes in a file of the repository, it is read from the
 * environment of the command (`keyVariable`).
 */
export const configSchema = z.object({
  environments: z.record(
    z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/),
    z.object({ applications: z.record(slug, address) }),
  ),
});
export type Config = z.output<typeof configSchema>;

/** The variable of the command that holds the admin key of an environment: `NEITHLY_STUDIO_KEY_STAGING`. */
export function keyVariable(environment: string) {
  return `NEITHLY_STUDIO_KEY_${environment.toUpperCase().replaceAll(/[^A-Z0-9]/g, "_")}`;
}

/** The key of an environment, under its name or the one it had before the rename. */
export function keyOf(env: NodeJS.ProcessEnv, environment: string) {
  const OLD_variable = keyVariable(environment).replace("NEITHLY_STUDIO_", "NOCODE_");
  return env[keyVariable(environment)] ?? env[OLD_variable];
}

/** Why the file could not be used, in a sentence for whoever runs the command. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

/** The file of the project and its name: the current one, else the one before the rename. */
async function configText(root: string) {
  for (const file of [CONFIG_FILE, OLD_CONFIG_FILE]) {
    try {
      return { file, text: await readFile(join(root, file), "utf-8") };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  throw new ConfigError(
    `No ${CONFIG_FILE} in ${root}. It says where each environment runs: ` +
      `{ "environments": { "staging": { "applications": { "api": "https://api.example.com" } } } }`,
  );
}

export async function readConfig(root: string): Promise<Config> {
  const { file, text } = await configText(root);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ConfigError(`${file} is not JSON`);
  }
  const parsed = configSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new ConfigError(`${file}: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
  }
  return parsed.data;
}
