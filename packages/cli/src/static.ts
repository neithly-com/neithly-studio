import { indexProject, type Problem } from "@repo/element-index";

import { readSources } from "#src/code";

/** What the code alone says of itself, with nothing running (ADR 0019). */
export interface StaticCheck {
  /** The files read: element files, modules and controllers. */
  files: number;
  problems: Problem[];
  /** 0 no error (warnings do not fail), 1 at least one error. */
  exitCode: 0 | 1;
}

/**
 * Reads the working tree as the editor reads a branch, with the same index (`@repo/element-index`),
 * and reports the problems it finds: slugs, durability of workflows, declarations, tables, routes.
 * It reads files and runs nothing, so a CI can run it before anything is installed. The problems
 * that need the history (`breaking-without-version`) are the executor's: the working tree has none.
 */
export async function checkProject(root: string): Promise<StaticCheck> {
  const files = await readSources(root);
  const { problems } = indexProject(files);
  return {
    files: files.length,
    problems,
    exitCode: problems.some((problem) => problem.severity === "error") ? 1 : 0,
  };
}
