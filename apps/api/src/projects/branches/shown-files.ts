import { type Db, draftsTable } from "@repo/db";
import { and, eq } from "drizzle-orm";

import { type ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";

/** What the editor shows of a file: its draft, or the file of the branch. */
export interface Shown {
  content: string;
  base: string;
  baseSha: string | null;
  previous: string | null;
}

/** Reads a file as a branch is shown, its drafts over `head`; nothing when it is not there. */
export type ReadShown = (path: string) => Promise<Shown | undefined>;

export async function shownFiles(
  db: Db,
  executor: ExecutorClient,
  { projectId, branch, head }: { projectId: string; branch: string; head: string },
): Promise<ReadShown> {
  const rows = await db
    .select()
    .from(draftsTable)
    .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)));
  const byPath = new Map(rows.map((row) => [row.path, row]));
  return async (path) => {
    const draft = byPath.get(path);
    if (draft) {
      // A draft that deletes the file: it is not there.
      if (draft.content === null) return undefined;
      return {
        content: draft.content,
        base: draft.base,
        baseSha: draft.baseSha,
        previous: draft.updatedAt.toISOString(),
      };
    }
    try {
      const file = await executor.file(projectId, branch, path, head);
      return file.content === null
        ? undefined
        : { content: file.content, base: head, baseSha: file.sha, previous: null };
    } catch (error) {
      if (error instanceof ExecutorError && error.problem === "not_found") return undefined;
      throw error;
    }
  };
}
