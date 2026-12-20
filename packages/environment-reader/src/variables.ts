import {
  adminVariablesSchema,
  type EnvironmentProblem,
  MAX_VARIABLES,
  variableNameSchema,
} from "@repo/schemas";

import type { AdminReader, AdminTarget } from "./admin-reader";
import { EnvironmentError } from "./errors";

/**
 * The variables an application expects its environment to set, from the `.env.example` of its
 * code: a line `NAME=value` with a value. A line with no value (`ADMIN_API_KEY=`) is optional, as
 * the variables file of the template says; a comment, a blank line or a name that is none is
 * skipped. The values are read to tell the two apart and never kept (ADR 0042).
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
