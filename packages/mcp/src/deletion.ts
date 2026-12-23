import {
  afterDeletion,
  type DeletedFile,
  deletedFile,
  importPattern,
  readsImports,
} from "@repo/element-index";

import type { Api } from "#src/api";
import { formatted, readShown, repository } from "#src/files";

// What deleting a file does to the other files of the branch, as the console's `deletion-plan.ts`
// reads it: the files that import it get its imports and registrations taken out, and a file it
// leaves with nothing of its own (a controller that lost its last route) goes with it. The API
// takes them together with the deletion, all or none. Without this, deleting a workflow left
// `app.module.ts` importing a file that was gone (test of 2026-12-23, H6).

/** The most files one deletion takes (`MAX_REWRITES` of `@repo/schemas`, which this package does not use). */
const MOST_FILES = 200;
/** The longest text a search takes. */
const MAX_QUERY = 200;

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
  const first = readsImports(path) ? (await readShown(api, project, branch, path))?.text : "";
  let queue: DeletedFile[] = [deletedFile(path, first)];
  const gone = new Set([path]);
  const listers = new Map<
    string,
    {
      text: string;
      base: string;
      baseSha: string | null;
      shown: string;
      undone: string[];
      of: DeletedFile[];
    }
  >();
  const deletes: string[] = [];
  let complete = true;
  while (queue.length > 0) {
    const wave = queue;
    queue = [];
    const found = new Set<string>();
    for (const deleted of wave) {
      const answer = (await api.send("POST", `${repository(project)}/search`, {
        branch,
        query: importPattern(deleted.path).slice(0, MAX_QUERY),
        regex: true,
        caseSensitive: true,
        wholeWord: false,
      })) as Searched;
      complete &&= !answer.truncated && !answer.partial && !answer.timedOut;
      for (const file of answer.files) found.add(file.path);
    }
    for (const file of [...found].filter(readsImports).toSorted()) {
      if (gone.has(file)) continue;
      if (!listers.has(file)) {
        const shown = await readShown(api, project, branch, file);
        // A file a draft deletes, or no text: it names nothing.
        if (!shown) continue;
        listers.set(file, { ...shown, shown: shown.text, undone: [], of: [] });
      }
      const lister = listers.get(file)!;
      for (const deleted of wave) {
        if (!new RegExp(importPattern(deleted.path)).test(lister.shown)) continue;
        const after = afterDeletion(file, lister.text, deleted);
        lister.text = after.text;
        lister.undone.push(...after.undone);
        lister.of.push(deleted);
        if (after.emptied) {
          gone.add(file);
          deletes.push(file);
          queue.push(deletedFile(file, after.text));
          break;
        }
      }
    }
  }

  const rewrites: Rewrite[] = [];
  const undone: DeletionPlan["undone"] = [];
  const mentions: DeletionPlan["mentions"] = [];
  for (const [file, lister] of [...listers].toSorted(([a], [b]) => a.localeCompare(b))) {
    if (gone.has(file)) continue;
    const lines = new Map<number, string>();
    for (const deleted of lister.of) {
      for (const mention of afterDeletion(file, lister.text, deleted).mentions) {
        lines.set(mention.line, mention.text);
      }
    }
    if (lines.size > 0) {
      mentions.push({
        path: file,
        lines: [...lines].toSorted(([a], [b]) => a - b).map(([line, text]) => ({ line, text })),
      });
    }
    if (lister.text === lister.shown) continue;
    rewrites.push({
      path: file,
      content: await formatted(api, project, branch, file, lister.text),
      base: lister.base,
      baseSha: lister.baseSha,
    });
    undone.push({ path: file, undone: lister.undone });
  }
  if (rewrites.length + deletes.length > MOST_FILES) {
    throw new Error(`Deleting ${path} touches more than ${MOST_FILES} files: delete them in parts`);
  }
  return { rewrites, deletes, undone, mentions, complete };
}
