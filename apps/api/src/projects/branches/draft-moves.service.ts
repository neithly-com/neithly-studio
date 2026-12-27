import { Inject, Injectable } from "@nestjs/common";
import { type Db, draftsTable } from "@repo/db";
import {
  type deleteFileSchema,
  type Draft,
  MAX_DRAFT_LENGTH,
  type moveDraftSchema,
} from "@repo/schemas";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";

import { DB } from "#src/database";
import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import {
  type Row,
  type Tx,
  draftOf,
  draftWhere,
  savedDraft,
} from "#src/projects/branches/draft-rows";
import { blobOf, bytesOf, deleteIn, rewriteIn } from "#src/projects/branches/draft-writes";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";

/**
 * The moves and the deletions of files as drafts (F-deplacer), all or none, with the rewrites of
 * the imports they break. Cut from `DraftsService`: it uses the drafts only through their rows.
 */
@Injectable()
export class DraftMovesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(BranchCommits) private readonly branchCommits: BranchCommits,
  ) {}

  /**
   * A file of the branch as a draft holds it: its text, or its bytes in base64 (a binary file, or
   * a text git does not read as UTF-8). Null content past the 2 MB a draft holds.
   */
  async asDraft(projectId: string, branch: string, path: string) {
    let file;
    try {
      file = await this.executor.file(projectId, branch, path);
    } catch (error) {
      // The executor reads no file past 2 MB, text or bytes: too large for a draft.
      if (error instanceof ExecutorError && error.statusCode === 413) {
        return { content: null, encoding: "base64" as const };
      }
      throw error;
    }
    if (file.content !== null) return { content: file.content, encoding: "utf-8" as const };
    if (file.size > MAX_DRAFT_LENGTH) return { content: null, encoding: "base64" as const };
    const raw = await this.executor.raw(projectId, branch, path);
    return { content: raw.content, encoding: "base64" as const };
  }

  /**
   * Moves a file as drafts (F-deplacer), all or none. `to` gets the text the editor shows at
   * `from` (its draft's, or the branch's), or the bytes of a binary file; `from` is deleted from
   * the head, or its draft given up when only a draft added it. `to` must be free: no file of the branch, no draft, unless a draft
   * deletes the branch's file there; the move then puts it back with the text moved, as the
   * branch's when it is the same text. So the same move the other way undoes it.
   *
   * With it, the imports it breaks (F-deplacer), as the editor named them again: the text `to`
   * gets instead, and the files that import it, saved as they are typed, the last save winning.
   * One that the same move the other way puts back as the head has it has its draft given up.
   */
  async move(projectId: string, body: z.output<typeof moveDraftSchema>) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, body.branch);
    const { branch, from, to, rewrites } = body;
    const rewritten = rewrites.map((rewrite) => rewrite.path);
    const status = await this.executor.status(projectId, {
      branch,
      paths: [from, to, ...rewritten],
    });
    const shaOf = (path: string) => status.files.find((file) => file.path === path)?.sha ?? null;
    const [fromSha, toSha] = [shaOf(from), shaOf(to)];
    // Read before the transaction, which holds no lock while the executor answers.
    const onBranch = fromSha === null ? undefined : await this.asDraft(projectId, branch, from);
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(draftsTable)
        .where(
          and(
            eq(draftsTable.projectId, projectId),
            eq(draftsTable.branch, branch),
            inArray(draftsTable.path, [from, to, ...rewritten]),
          ),
        )
        .for("update");
      const fromRow = rows.find((row) => row.path === from);
      const toRow = rows.find((row) => row.path === to);

      let content: string;
      let encoding: Row["encoding"];
      if (fromRow) {
        if (fromRow.content === null) {
          throw new ExecutorError(404, "not_found", `${from} is deleted by a draft on ${branch}`);
        }
        ({ content, encoding } = fromRow);
      } else if (onBranch) {
        if (onBranch.content === null) {
          throw new ExecutorError(
            413,
            "too_large",
            `${from} is too large for a draft: more than 2 MB`,
          );
        }
        ({ content, encoding } = onBranch);
      } else {
        throw new ExecutorError(404, "not_found", `No file ${from} on ${branch}`);
      }
      if (body.content !== undefined) {
        if (encoding === "base64") {
          throw new ExecutorError(
            400,
            "invalid",
            `${from} is no text: it has no imports to rewrite`,
          );
        }
        content = body.content;
      }
      const taken = (by: string) =>
        new ExecutorError(409, "file_exists", `${to} ${by} on ${branch} already`);
      if (toRow && toRow.content !== null) throw taken("has a draft");
      if (!toRow && toSha !== null) throw taken("is");

      // `to`: new, or the branch's file a draft deleted, put back.
      let moved: Draft | null = null;
      const renames = fromRow?.renames ?? [];
      if (toRow && toSha !== null && blobOf(bytesOf(content, encoding)) === toSha) {
        await tx.delete(draftsTable).where(draftWhere(projectId, branch, to));
      } else if (toRow) {
        const [row] = await tx
          .update(draftsTable)
          .set({
            content,
            encoding,
            base: status.head,
            baseSha: toSha,
            savedBy: null,
            savedByAccount: null,
            renames,
            updatedAt: sql`now()`,
          })
          .where(draftWhere(projectId, branch, to))
          .returning();
        moved = savedDraft(row);
      } else {
        // No row to lock: a draft saved there meanwhile is not written over.
        const [row] = await tx
          .insert(draftsTable)
          .values({
            projectId,
            branch,
            path: to,
            content,
            encoding,
            base: status.head,
            baseSha: null,
            renames,
          })
          .onConflictDoNothing()
          .returning();
        if (!row) throw taken("has a draft");
        moved = draftOf(row);
      }

      // `from`: deleted from the head, or, not on the branch, its draft given up.
      const left = await deleteIn(tx, projectId, branch, from, status.head, fromSha);
      // The files whose imports name it at its new place.
      const saved = await rewriteIn(tx, projectId, branch, rewrites, shaOf);
      return { from: left, to: moved, rewritten: saved };
    });
  }

  /**
   * Deletes a file as a draft (F-deplacer), all or none: from the head, or, not on the branch, its
   * draft given up; a draft that changed it gives way to the deletion. With it, the files that
   * listed it, as the editor wrote them again without it, saved as {@link move} saves the files it
   * rewrote. A file that is not there, or that a draft deletes already, is not found.
   */
  async deleteFile(projectId: string, body: z.output<typeof deleteFileSchema>) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, body.branch);
    const { branch, path, rewrites, deletes } = body;
    const status = await this.executor.status(projectId, {
      branch,
      paths: [path, ...deletes, ...rewrites.map((rewrite) => rewrite.path)],
    });
    const shaOf = (file: string) => status.files.find((one) => one.path === file)?.sha ?? null;
    return this.db.transaction(async (tx) => {
      // Each there, from the branch or a draft, before any is deleted: all or none.
      for (const file of [path, ...deletes]) {
        await this.refuseGone(tx, projectId, branch, file, shaOf(file));
      }
      const file = await deleteIn(tx, projectId, branch, path, status.head, shaOf(path));
      const deleted: { path: string; draft: Draft | null }[] = [];
      for (const other of deletes) {
        const draft = await deleteIn(tx, projectId, branch, other, status.head, shaOf(other));
        deleted.push({ path: other, draft });
      }
      const rewritten = await rewriteIn(tx, projectId, branch, rewrites, shaOf);
      return { file, rewritten, deleted };
    });
  }

  /**
   * A 404 for a file a deletion cannot take: one a draft deletes already, or one neither the
   * branch (`sha` null) nor a draft has. Its draft is locked until the transaction ends.
   */
  async refuseGone(tx: Tx, projectId: string, branch: string, path: string, sha: string | null) {
    const [row] = await tx
      .select()
      .from(draftsTable)
      .where(draftWhere(projectId, branch, path))
      .for("update");
    if (row?.content === null) {
      throw new ExecutorError(404, "not_found", `${path} is deleted by a draft on ${branch}`);
    }
    if (!row && sha === null) {
      throw new ExecutorError(404, "not_found", `No file ${path} on ${branch}`);
    }
  }
}
