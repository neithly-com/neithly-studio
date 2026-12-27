import { stat } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { apartPath } from "#src/apart";

/** What Node loads before a command of a project: `hoisted-packages-hook.ts`, bundled in `dist`. */
const HOOK = `--import=${pathToFileURL(apartPath("hoisted-packages-hook").path).href}`;

/** Whether the packages of a project come from the shared store: it then has a view of it. */
async function viewed(home: string) {
  return stat(join(home, ".store-view")).then(
    () => true,
    () => false,
  );
}

/**
 * The environment of a command of a project: its `NODE_OPTIONS`, and what a project linked from
 * the shared store needs on top. A reinstall made before a script (pnpm's `verifyDepsBeforeRun`)
 * would replace the links to its view by its own copy of every package, fetched again into a store
 * that nothing cleans: the tool installs on its own.
 */
export async function nodeEnvironment(
  home: string,
  options: string,
): Promise<Record<string, string>> {
  if (!(await viewed(home))) return { NODE_OPTIONS: options };
  return {
    NODE_OPTIONS: `${options} ${HOOK}`,
    pnpm_config_verify_deps_before_run: "false",
  };
}
