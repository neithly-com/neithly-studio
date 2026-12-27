import { type Db, draftsTable as drafts } from "@repo/db";
import type { Draft, DraftSummary } from "@repo/schemas";
import { and, eq } from "drizzle-orm";

export type Row = typeof drafts.$inferSelect;

/** What a draft does to its file, as the lists show it. */
export const kindOf = (row: Row): DraftSummary["kind"] =>
  row.content === null ? "deleted" : row.baseSha === null ? "added" : "modified";

/** A draft as the API sends it. */
export const draftOf = (row: Row): Draft => ({
  branch: row.branch,
  path: row.path,
  content: row.content,
  encoding: row.encoding,
  base: row.base,
  baseSha: row.baseSha,
  updatedAt: row.updatedAt.toISOString(),
  savedBy: row.savedBy,
  renames: row.renames,
});

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The one draft of a path on a branch of a project. */
export const draftWhere = (projectId: string, branch: string, path: string) =>
  and(eq(drafts.projectId, projectId), eq(drafts.branch, branch), eq(drafts.path, path));
