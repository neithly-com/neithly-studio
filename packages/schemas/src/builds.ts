import { parse } from "yaml";

// Its own entry point (`@repo/schemas/builds`): the console does not load a YAML reader.
// What `pnpm-workspace.yaml` decides on the install scripts (ADR 0089), read as YAML: pnpm writes
// `permissions: { name: { build: false } }`, or `allowBuilds: { name: false }` in a file that has no
// `permissions` block, and a person may write either in any form YAML has (flow style, any
// indentation, a comment ending a line). Never written: pnpm does that, as the project's user.

/**
 * The packages the file decides on, each allowed (true) or blocked (false). undefined when the
 * text is not YAML: no decision can be read from it.
 */
export function buildDecisions(workspace: string): Map<string, boolean> | undefined {
  let document: unknown;
  try {
    document = parse(workspace);
  } catch {
    return undefined;
  }
  const decisions = new Map<string, boolean>();
  if (typeof document !== "object" || document === null) return decisions;
  const { permissions, allowBuilds } = document as Record<string, unknown>;
  if (typeof permissions === "object" && permissions !== null) {
    for (const [name, entry] of Object.entries(permissions)) {
      const build = (entry as { build?: unknown } | null)?.build;
      if (typeof build === "boolean") decisions.set(name, build);
    }
  }
  if (typeof allowBuilds === "object" && allowBuilds !== null) {
    for (const [name, allowed] of Object.entries(allowBuilds)) {
      if (typeof allowed === "boolean" && !decisions.has(name)) decisions.set(name, allowed);
    }
  }
  // The older spellings of the same allowance: a developer must not get round the rule with them.
  const legacy = (document as Record<string, unknown>).onlyBuiltDependencies;
  if (Array.isArray(legacy)) {
    for (const name of legacy) {
      if (typeof name === "string" && !decisions.has(name)) decisions.set(name, true);
    }
  }
  if ((document as Record<string, unknown>).dangerouslyAllowAllBuilds === true) {
    decisions.set("*", true);
  }
  return decisions;
}

/** The packages a text allows that the text before it did not: what only an admin may decide. */
export function newlyAllowed(before: string | undefined, after: string) {
  const was = before === undefined ? new Map<string, boolean>() : buildDecisions(before);
  const now = buildDecisions(after);
  if (now === undefined) return [];
  return [...now]
    .filter(([name, allowed]) => allowed && was?.get(name) !== true)
    .map(([name]) => name);
}
