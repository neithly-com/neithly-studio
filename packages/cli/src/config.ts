import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

/** The file that says where each environment of the project runs, at the root of the repository. */
export const CONFIG_FILE = "nocode.json";

const address = z.url({ protocol: /^https?$/ });
const slug = z.string().regex(/^[a-z][a-z0-9-]*$/);

/**
 * `nocode.json`: for each environment, the address of each application of `apps/`. Addresses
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

/** The variable of the command that holds the admin key of an environment: `NOCODE_KEY_STAGING`. */
export function keyVariable(environment: string) {
  return `NOCODE_KEY_${environment.toUpperCase().replaceAll(/[^A-Z0-9]/g, "_")}`;
}

/** Why the file could not be used, in a sentence for whoever runs the command. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

export async function readConfig(root: string): Promise<Config> {
  let text: string;
  try {
    text = await readFile(join(root, CONFIG_FILE), "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new ConfigError(
        `No ${CONFIG_FILE} in ${root}. It says where each environment runs: ` +
          `{ "environments": { "staging": { "applications": { "api": "https://api.example.com" } } } }`,
      );
    }
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ConfigError(`${CONFIG_FILE} is not JSON`);
  }
  const parsed = configSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new ConfigError(`${CONFIG_FILE}: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
  }
  return parsed.data;
}
