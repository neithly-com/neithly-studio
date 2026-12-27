import { type Db, draftsTable } from "@repo/db";
import { and, eq } from "drizzle-orm";

/**
 * The drafts of a branch as the element index reads them: the text each saves, or null where it
 * deletes the file. A binary draft is left out: the index reads no binary file, and the file stays
 * as the commit has it.
 */
export async function draftSourcesOf(db: Db, projectId: string, branch: string) {
  const rows = await db
    .select({
      path: draftsTable.path,
      content: draftsTable.content,
      encoding: draftsTable.encoding,
    })
    .from(draftsTable)
    .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)));
  return rows.flatMap(({ path, content, encoding }) =>
    encoding === "utf-8" ? [{ path, content }] : [],
  );
}
