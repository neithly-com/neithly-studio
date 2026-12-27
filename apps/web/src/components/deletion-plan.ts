import { type Mention, planDeletion, type PlannedDeletion, SCHEMA_PATH } from "@repo/element-index";
import { MAX_REWRITES } from "@repo/schemas";
import type { QueryClient } from "@tanstack/react-query";

import {
  deleteRepositoryFile,
  getReadDraftQueryKey,
  searchRepository,
} from "#src/api/generated/api";
import { formatted, readShown, settledFile } from "#src/components/new-element";
import { i18n } from "#src/i18n/i18n";
import { logFailure } from "#src/lib/log-failure";

// What deleting a file from the explorer, or a whole folder (test of 2026-12-15, L15), does to the
// other files of the branch (the owner's ask of 2026-12-09), read when « Supprimer » is asked, as
// `planDeletion` of the element index works it out, over the branch as the editor shows it.

export type { Mention };

/** The most files a folder deleted may have: what one deletion takes (`deleteFileSchema`). */
export const MAX_DELETED = MAX_REWRITES;

/** What deleting files does, as {@link deletionPlan} reads it. */
export interface DeletionPlan extends PlannedDeletion {
  /** Whether it is a table the schema exports: the next commit's migration drops it. */
  dropsTable: boolean;
}

/**
 * The files a search of the branch finds for `query`, a regular expression, and whether it read
 * them all. One that does not answer finds none, and is not complete.
 */
async function found(projectId: string, branch: string, query: string) {
  try {
    const result = await searchRepository(projectId, {
      branch,
      query,
      regex: true,
      caseSensitive: true,
      wholeWord: false,
    });
    return {
      paths: result.files.map((file) => file.path),
      complete: !result.truncated && !result.partial && !result.timedOut,
    };
  } catch (error) {
    logFailure("The search for the files that use it did not answer", error);
    return { paths: [], complete: false };
  }
}

/** A file whose draft waits to be saved again: nothing is deleted before. */
export class DeletionWaits extends Error {}

/**
 * What deleting `files` does to the other files of the branch, each read once what its pane saves
 * has landed.
 */
export async function deletionPlan(
  projectId: string,
  branch: string,
  files: readonly string[],
): Promise<DeletionPlan> {
  const plan = await planDeletion(
    {
      text: async (path) => (await readShown(projectId, branch, path))?.text,
      shown: async (file) => {
        const settled = await settledFile(projectId, branch, file);
        if ("failure" in settled) {
          throw new DeletionWaits(i18n.t("editor:drafts.unsaved", { file }));
        }
        return settled.shown ?? undefined;
      },
      search: (query) => found(projectId, branch, query),
      format: (path, text) => formatted(projectId, branch, path, text),
    },
    files,
  );
  if (plan.rewrites.length > MAX_REWRITES) {
    throw new DeletionWaits(
      i18n.t("editor:deletion.tooMany", { count: plan.rewrites.length, most: MAX_REWRITES }),
    );
  }
  return { ...plan, dropsTable: plan.rewrites.some((rewrite) => rewrite.path === SCHEMA_PATH) };
}

/**
 * Deletes files as drafts, as their plan says, all or none. The panes read what each leaves: a
 * draft that deletes it, or none for a file that only a draft added.
 */
export async function deleteAsDrafts(
  queryClient: QueryClient,
  projectId: string,
  branch: string,
  files: readonly string[],
  plan: DeletionPlan,
) {
  const [path, ...others] = files;
  const deletes = [...others, ...plan.deletes.map((other) => other.path)];
  const deleted = await deleteRepositoryFile(projectId, {
    branch,
    path: path!,
    rewrites: plan.rewrites.map(({ path: listed, content, base, baseSha }) => ({
      path: listed,
      content,
      base,
      baseSha,
    })),
    ...(deletes.length > 0 && { deletes }),
  });
  for (const [at, draft] of [
    [path!, deleted.file],
    ...deleted.rewritten.map((rewrite) => [rewrite.path, rewrite.draft] as const),
    ...deleted.deleted.map((other) => [other.path, other.draft] as const),
  ] as const) {
    const key = getReadDraftQueryKey(projectId, { branch, path: at });
    if (draft) queryClient.setQueryData(key, draft);
    else queryClient.removeQueries({ queryKey: key });
  }
}
