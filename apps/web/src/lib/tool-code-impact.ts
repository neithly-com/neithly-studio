import type { ToolCode } from "#src/api/generated/api.schemas";

/** What a file of the update is part of, as far as taking it or not matters to a developer. */
export const IMPACTS = ["engine", "admin", "migrations", "configuration", "other"] as const;
export type Impact = (typeof IMPACTS)[number];

/** Where the tool writes each kind of code in a project (ADR 0030): the folders and files below. */
export function impactOf(path: string): Impact {
  if (path.startsWith("packages/workflow/")) return "engine";
  if (/^apps\/[^/]+\/src\/admin\//.test(path)) return "admin";
  if (path.startsWith("packages/db/migrations/")) return "migrations";
  // Root files (pnpm, Turborepo, TypeScript, Docker) and the shared presets.
  if (!path.includes("/") || path.startsWith("tooling/") || path.startsWith("docker/")) {
    return "configuration";
  }
  return "other";
}

/**
 * The files an update changes, counted by what they are part of (those it merges alone, and those
 * in conflict), in the order of `IMPACTS`, none left at zero.
 */
export function impactsOf(code: Pick<ToolCode, "files" | "conflicts">) {
  const counts = new Map<Impact, number>();
  for (const { path } of [...code.files.items, ...code.conflicts]) {
    const impact = impactOf(path);
    counts.set(impact, (counts.get(impact) ?? 0) + 1);
  }
  return IMPACTS.filter((impact) => counts.has(impact)).map((impact) => ({
    impact,
    count: counts.get(impact)!,
  }));
}
