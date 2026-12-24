import { planDeletion } from "@repo/element-index";

import type { Api } from "#src/api";
import { formatted, readShown, repository } from "#src/files";

// What deleting a file does to the other files of the branch, as `planDeletion` of the element index
// works it out, for the console's explorer too: the files that list it get it taken out, and a file
// it leaves with nothing of its own (a controller that lost its last route) goes with it. The API
// takes them together with the deletion, all or none. Without this, deleting a workflow left
// `app.module.ts` importing a file that was gone (test of 2026-12-23, H6).

/** The most files one deletion takes (`MAX_REWRITES` of `@repo/schemas`, which this package does not use). */
const MOST_FILES = 200;

export interface Rewrite {
  path: string;
  content: string;
  base: string;
  baseSha: string | null;
}

export interface DeletionPlan {
  rewrites: Rewrite[];
  /** Files left with nothing of their own, deleted with it. */
  deletes: string[];
  /** What is taken out of the other files, in words. */
  undone: { path: string; undone: string[] }[];
  /** The lines that still name a deleted file: for the caller to fix by hand. */
  mentions: { path: string; lines: { line: number; text: string }[] }[];
  /** Whether the search read every file of the branch. */
  complete: boolean;
}

interface Searched {
  files: { path: string }[];
  truncated?: boolean;
  partial?: boolean;
  timedOut?: boolean;
}

/** The plan to delete `path` on `branch`. */
export async function deletionPlan(
  api: Api,
  project: string,
  branch: string,
  path: string,
): Promise<DeletionPlan> {
  const text = async (file: string) => (await readShown(api, project, branch, file))?.text;
  const plan = await planDeletion(
    {
      text,
      shown: (file) => readShown(api, project, branch, file),
      search: async (query) => {
        const answer = (await api.send("POST", `${repository(project)}/search`, {
          branch,
          query,
          regex: true,
          caseSensitive: true,
          wholeWord: false,
        })) as Searched;
        return {
          paths: answer.files.map((file) => file.path),
          complete: !answer.truncated && !answer.partial && !answer.timedOut,
        };
      },
      format: (file, content) => formatted(api, project, branch, file, content),
    },
    [path],
  );
  const deletes = plan.deletes.map((other) => other.path);
  if (plan.rewrites.length + deletes.length > MOST_FILES) {
    throw new Error(`Deleting ${path} touches more than ${MOST_FILES} files: delete them in parts`);
  }
  return {
    rewrites: plan.rewrites.map(({ path: file, content, base, baseSha }) => ({
      path: file,
      content,
      base,
      baseSha,
    })),
    deletes,
    undone: plan.rewrites.map(({ path: file, undone }) => ({ path: file, undone })),
    // Numbered as the rewritten file is: that is the draft the caller reads to fix them.
    mentions: plan.mentions.map(({ path: file, lines }) => ({
      path: file,
      lines: lines.map(({ rewrittenLine, text }) => ({ line: rewrittenLine, text })),
    })),
    complete: plan.complete,
  };
}
