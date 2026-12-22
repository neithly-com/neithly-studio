import {
  adminVariablesSchema,
  type EnvironmentProblem,
  MAX_VARIABLES,
  variableNameSchema,
} from "@repo/schemas";
import { z } from "zod";

import type { AdminReader, AdminTarget } from "./admin-reader";
import { EnvironmentError } from "./errors";

/**
 * The variables an application expects its environment to set, from the `.env.example` of its
 * code: a line `NAME=value` with a value. A line with no value (`ADMIN_API_KEY=`) is optional, as
 * the variables file of the template says; a comment, a blank line or a name that is none is
 * skipped. The values are read to tell the two apart and never kept (ADR 0043).
 */
export function declaredVariables(example: string): string[] {
  const names = new Set<string>();
  for (const raw of example.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) {
      continue;
    }
    const equals = line.indexOf("=");
    if (equals === -1) {
      continue;
    }
    const name = line
      .slice(0, equals)
      .replace(/^export\s+/, "")
      .trim();
    const value = line.slice(equals + 1).trim();
    if (value !== "" && variableNameSchema.safeParse(name).success) {
      names.add(name);
    }
  }
  return [...names];
}

/** What of `nocode.extensions.json` says which variables the modules of an application read. */
const lockVariablesSchema = z.object({
  extensions: z.record(
    z.string(),
    z.object({
      apps: z.array(z.string()),
      env: z.array(z.object({ name: z.string(), secret: z.boolean() })),
    }),
  ),
});

function lockedVariables(lock: string | null, slug: string) {
  if (lock === null) return [];
  let json: unknown;
  try {
    json = JSON.parse(lock);
  } catch {
    // A file half written or broken by hand: the example still says what it says.
    return [];
  }
  const parsed = lockVariablesSchema.safeParse(json);
  if (!parsed.success) return [];
  return Object.values(parsed.data.extensions)
    .filter((extension) => extension.apps.includes(slug))
    .flatMap((extension) => extension.env);
}

/**
 * All the variables the application `slug` needs its environment to set (ADR 0043). Beyond those
 * of its `.env.example` that have a value:
 *
 * - the secrets of its modules, and their variables with no default, whose lines are empty;
 * - `API_KEY` when a route asks the key (`asksKey`).
 *
 * A variable of a module written with a value has that value as its default in the module: the
 * environment may leave it out.
 */
export function expectedVariables({
  example,
  lock,
  slug,
  asksKey,
}: {
  example: string;
  /** The text of `nocode.extensions.json`, null when the project has none. */
  lock: string | null;
  slug: string;
  asksKey: boolean;
}): string[] {
  const names = new Set(declaredVariables(example));
  const emptyLine = (name: string) => new RegExp(`^${name}=[ \\t]*\r?$`, "m").test(example);
  for (const { name, secret } of lockedVariables(lock, slug)) {
    if (!variableNameSchema.safeParse(name).success) continue;
    if (secret || emptyLine(name)) names.add(name);
    else names.delete(name);
  }
  if (asksKey) names.add("API_KEY");
  return [...names];
}

/** Whether a controller of an application has a route that asks its key (`@ForKey()`, ADR 0041). */
export const asksApiKey = (controller: string) => /^\s*@ForKey\(\)/m.test(controller);

/** What an application of an environment says is missing of what its code expects. */
export type VariablesCheck =
  | { state: "checked"; declared: number; missing: string[] }
  | { state: EnvironmentProblem; message: string };

/**
 * Asks the admin API of an application which of `names` it has no value for (revision 21). Only
 * the names go out, only the missing ones come back: never a value. A question is cut in parts of
 * at most MAX_VARIABLES names. An application of an older revision, or an environment that does
 * not answer, is a state with its message, never an error: the page tells it apart from "nothing
 * missing".
 */
export async function checkVariables(
  admin: AdminReader,
  target: AdminTarget,
  names: readonly string[],
): Promise<VariablesCheck> {
  if (names.length === 0) {
    return { state: "checked", declared: 0, missing: [] };
  }
  try {
    await admin.require(target, "variables");
    const missing: string[] = [];
    for (let start = 0; start < names.length; start += MAX_VARIABLES) {
      const answer = await admin.get(target, "variables", adminVariablesSchema, {
        query: { names: names.slice(start, start + MAX_VARIABLES).join(",") },
      });
      missing.push(...answer.missing);
    }
    return { state: "checked", declared: names.length, missing };
  } catch (error) {
    if (error instanceof EnvironmentError) {
      return { state: error.problem, message: error.message };
    }
    throw error;
  }
}
