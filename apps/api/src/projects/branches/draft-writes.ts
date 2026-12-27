import { createHash } from "node:crypto";

import { draftsTable } from "@repo/db";
import type { Draft, moveDraftSchema } from "@repo/schemas";
import { sql } from "drizzle-orm";
import type { z } from "zod";

import { type Row, type Tx, draftWhere, savedDraft } from "#src/projects/branches/draft-rows";

/** A file whose imports the editor wrote again, as the API receives it. */
type Rewrite = z.output<typeof moveDraftSchema>["rewrites"][number];

/** What a draft holds, as a commit writes it: its text, or its bytes. */
export const bytesOf = (content: string, encoding: Row["encoding"]) =>
  encoding === "base64" ? Buffer.from(content, "base64") : Buffer.from(content);

/** The id git gives a file as a blob: equal to the branch's, the file is the branch's. */
export const blobOf = (bytes: Buffer) =>
  createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");

/**
 * A file deleted as a draft, in a transaction: from the head (`sha`, its blob there), or, not on
 * the branch (`sha` null), its draft given up. Its draft then, none for one given up.
 */
export async function deleteIn(
  tx: Tx,
  projectId: string,
  branch: string,
  path: string,
  head: string,
  sha: string | null,
): Promise<Draft | null> {
  if (sha === null) {
    await tx.delete(draftsTable).where(draftWhere(projectId, branch, path));
    return null;
  }
  const values = {
    content: null,
    encoding: "utf-8" as const,
    base: head,
    baseSha: sha,
    savedBy: null,
    savedByAccount: null,
    renames: [],
    updatedAt: sql`now()`,
  };
  const [row] = await tx
    .insert(draftsTable)
    .values({ projectId, branch, path, ...values })
    .onConflictDoUpdate({
      target: [draftsTable.projectId, draftsTable.branch, draftsTable.path],
      set: values,
    })
    .returning();
  return savedDraft(row);
}

/**
 * Files whose imports the editor wrote again, saved in a transaction as they are typed, the last
 * save winning; one that comes back to the text of the head (`shaOf` its blob there) has its
 * draft given up. Their drafts, in the order given, null for one given up.
 */
export async function rewriteIn(
  tx: Tx,
  projectId: string,
  branch: string,
  rewrites: readonly Rewrite[],
  shaOf: (path: string) => string | null,
) {
  const saved: { path: string; draft: Draft | null }[] = [];
  for (const rewrite of rewrites) {
    const headSha = shaOf(rewrite.path);
    if (headSha !== null && blobOf(bytesOf(rewrite.content, "utf-8")) === headSha) {
      await tx.delete(draftsTable).where(draftWhere(projectId, branch, rewrite.path));
      saved.push({ path: rewrite.path, draft: null });
      continue;
    }
    const values = {
      content: rewrite.content,
      encoding: "utf-8" as const,
      base: rewrite.base,
      baseSha: rewrite.baseSha,
      savedBy: null,
      savedByAccount: null,
      updatedAt: sql`now()`,
    };
    const [row] = await tx
      .insert(draftsTable)
      .values({ projectId, branch, path: rewrite.path, ...values })
      .onConflictDoUpdate({
        target: [draftsTable.projectId, draftsTable.branch, draftsTable.path],
        set: values,
      })
      .returning();
    saved.push({ path: rewrite.path, draft: savedDraft(row) });
  }
  return saved;
}
