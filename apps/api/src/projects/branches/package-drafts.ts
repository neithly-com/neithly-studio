import { type Db, draftsTable } from "@repo/db";
import { and, eq } from "drizzle-orm";

import { ExecutorClient, ifUnreadable } from "#src/projects/repository/executor-client";

/**
 * What a package change writes (ADR 0089): the manifests, the decision on install scripts and the
 * lockfile. Drafts of these written by one call are one change: given up and committed together.
 */
export const PACKAGE_FILE = /(?:^|\/)package\.json$|^pnpm-(?:workspace|lock)\.yaml$/;
export const PACKAGE_FILE_SQL = "(^|/)package\\.json$|^pnpm-(workspace|lock)\\.yaml$";
export const LOCKFILE = "pnpm-lock.yaml";

/** The texts of the drafts of the manifests, the workspace file and the lockfile of a branch. */
export async function packageDraftsOf(db: Db, projectId: string, branch: string) {
  const rows = await db
    .select({
      path: draftsTable.path,
      content: draftsTable.content,
      encoding: draftsTable.encoding,
      updatedAt: draftsTable.updatedAt,
    })
    .from(draftsTable)
    .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)));
  return rows.flatMap((row) =>
    PACKAGE_FILE.test(row.path) && row.content !== null && row.encoding === "utf-8"
      ? [{ path: row.path, content: row.content, updatedAt: row.updatedAt }]
      : [],
  );
}

/** The text of a file at the head of the branch; undefined when it has none to read. */
export async function textOnBranch(
  executor: ExecutorClient,
  projectId: string,
  branch: string,
  path: string,
) {
  const file = await executor.file(projectId, branch, path).catch(ifUnreadable);
  return file?.content ?? undefined;
}
