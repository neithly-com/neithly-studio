/**
 * The process that indexes the files of a branch for the executor (`indexApart`): the index of a
 * big project takes seconds of one thread, and the executor serves every project, its Dev and its
 * language servers meanwhile. One index per process: it answers, then leaves.
 *
 * Its own Rspack entry (rspack.config.ts). It imports a package of the monorepo, so it runs only
 * bundled: from the sources the executor indexes in its own process (`index-runner.ts`).
 */
import { indexProject, type ProjectIndex } from "@repo/element-index";

import type { ApartAnswer } from "#src/apart";

process.once("message", (files: { path: string; text: string }[]) => {
  let answer: ApartAnswer<ProjectIndex>;
  try {
    answer = { found: indexProject(files) };
  } catch (error) {
    answer = { failed: error instanceof Error ? error.message : String(error) };
  }
  process.send?.(answer, undefined, {}, () => process.disconnect?.());
});
