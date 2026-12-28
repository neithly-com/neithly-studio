import { Inject, Injectable, Logger } from "@nestjs/common";
import { type Db, accountsTable, draftsTable } from "@repo/db";
import { afterDeletion, type DeletedFile, deletedFile } from "@repo/element-index";
import {
  type commitDraftsSchema,
  commitTitleProblem,
  type Draft,
  draftConflicts,
  type deleteFileSchema,
  type RepositorySearch,
  type saveDraftSchema,
  type saveDraftsSchema,
  type startChecksSchema,
} from "@repo/schemas";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";

import { DB } from "#src/database";
import { messageOf } from "#src/projects/background";
import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import { composeRenames } from "#src/projects/branches/column-renames";
import {
  type Committer,
  DraftCommitChecks,
} from "#src/projects/branches/draft-commit-checks.service";
import { DraftMovesService } from "#src/projects/branches/draft-moves.service";
import {
  type Row,
  type Tx,
  draftOf,
  draftWhere,
  heldByBranch,
  kindOf,
} from "#src/projects/branches/draft-rows";
import { keptRuns } from "#src/projects/branches/kept-runs";
import {
  LOCKFILE,
  PACKAGE_FILE,
  PACKAGE_FILE_SQL,
  packageDraftsOf,
  textOnBranch,
} from "#src/projects/branches/package-drafts";
import { type ReadShown, shownFiles } from "#src/projects/branches/shown-files";
import { DevService } from "#src/projects/dev/dev.service";
import type { CommitAuthor } from "#src/projects/repository/commit-author";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";

/**
 * The drafts of the editor (ADR 0019): kept by the platform, by branch and path, saved as they
 * are typed; merged with what the branch committed since; committed together, after which they go.
 */
@Injectable()
export class DraftsService {
  private readonly logger = new Logger(DraftsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(DevService) private readonly dev: DevService,
    @Inject(BranchCommits) private readonly branchCommits: BranchCommits,
    @Inject(DraftCommitChecks) private readonly checks: DraftCommitChecks,
    @Inject(DraftMovesService) private readonly moves: DraftMovesService,
  ) {}

  /**
   * A branch as the editor shows it: its head, and a reader of its files, the drafts over the head.
   * What an extension is written over, so that a draft already there is kept and merged, not lost.
   */
  async shown(projectId: string, branch: string): Promise<{ head: string; read: ReadShown }> {
    await this.repositories.existing(projectId);
    const { branches } = await this.executor.describeWorkspace(projectId);
    const head = branches.find((known) => known.name === branch)?.head;
    if (head === undefined) {
      throw new ExecutorError(404, "not_found", `No branch ${branch} with a commit`);
    }
    return { head, read: await shownFiles(this.db, this.executor, { projectId, branch, head }) };
  }

  private where(projectId: string, branch: string, path: string) {
    return draftWhere(projectId, branch, path);
  }

  /** The row as it was read: unchanged since, by its text and base (a timestamp read in
   * JavaScript loses its microseconds). */
  /**
   * The `.gitkeep` that a commit adds or removes by itself (#499): git keeps no empty folder, so an
   * empty `.gitkeep` holds one. It goes when the commit puts a file in its folder, and comes back
   * when the commit empties a folder of its files, unless the commit deletes a whole folder (several
   * files, all under it: the folder is to go). Only an empty `.gitkeep` is the tool's own:
   * one with a text is the project's and stays.
   */
  private async gitkeepChanges(
    projectId: string,
    branch: string,
    rows: readonly Row[],
  ): Promise<{ path: string; content: string | null }[]> {
    const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
    const touched = rows.filter((row) => !row.path.endsWith("/.gitkeep"));
    const deletions = touched.filter((row) => row.content === null);
    // Several files, all under one folder: a folder deleted. One file alone is a file deleted: its
    // folder, emptied, stays (a folder of one file deleted from the explorer keeps its `.gitkeep`
    // all the same: nothing in the commit tells the two apart).
    const wholeFolder = (folder: string) =>
      deletions.length > 1 && deletions.every((row) => row.path.startsWith(`${folder}/`));
    // A folder deleted with others (an application: its subfolders are emptied by the same
    // commit): one of its ancestors is left with no file at all. Its subfolders go with it, so none
    // gets a `.gitkeep` back, and one it had goes (G8). Read from the branch's file list; where it
    // cannot be read, only a folder deleted whole by its own files counts.
    let left: readonly string[] | undefined;
    try {
      const gone = new Set(deletions.map((row) => row.path));
      const { paths } = await this.executor.fileList(projectId, branch);
      left = [
        ...paths.filter((path) => !gone.has(path)),
        ...touched.filter((row) => row.content !== null).map((row) => row.path),
      ].filter((path) => !path.endsWith("/.gitkeep"));
    } catch (error) {
      this.logger.warn(
        `The files of ${branch} in ${projectId} are not listed: ${messageOf(error)}`,
      );
      left = undefined;
    }
    const goes = (folder: string) => {
      if (wholeFolder(folder)) return true;
      if (deletions.length < 2 || !left) return false;
      for (let at = folder.indexOf("/"); at !== -1; at = folder.indexOf("/", at + 1)) {
        const above = folder.slice(0, at + 1);
        if (!left.some((path) => path.startsWith(above))) return true;
      }
      return !left.some((path) => path.startsWith(`${folder}/`));
    };
    const changes: { path: string; content: string | null }[] = [];
    for (const folder of new Set(touched.map((row) => folderOf(row.path)))) {
      if (folder === "") continue;
      const keep = `${folder}/.gitkeep`;
      // The commit says what it does to the keeper itself: nothing more to do.
      if (rows.some((row) => row.path === keep)) continue;
      let entries: { path: string; type: string; size: number | null }[] = [];
      try {
        entries = (await this.executor.tree(projectId, branch, folder)).entries;
      } catch {
        // A folder the branch does not have: nothing there to take away, and one to put back only
        // if it had held something.
        continue;
      }
      const after = new Set(entries.map((entry) => entry.path));
      for (const row of touched.filter((item) => folderOf(item.path) === folder)) {
        if (row.content === null) after.delete(row.path);
        else after.add(row.path);
      }
      const held = entries.find((entry) => entry.path === keep);
      after.delete(keep);
      if (held && held.size === 0 && after.size > 0) {
        changes.push({ path: keep, content: null });
      } else if (!held && after.size === 0 && !goes(folder)) {
        changes.push({ path: keep, content: "" });
      } else if (held && held.size === 0 && after.size === 0 && goes(folder)) {
        changes.push({ path: keep, content: null });
      }
    }
    return [...changes, ...(await this.staleKeepers(projectId, branch, rows, changes))];
  }

  /**
   * The empty `.gitkeep` files that older commits left beside other files, in folders this commit
   * does not touch (feedback p. 10): they hold nothing, and go with it. A folder holds something
   * when any path is under it, a file of a subfolder too.
   */
  private async staleKeepers(
    projectId: string,
    branch: string,
    rows: readonly Row[],
    decided: readonly { path: string }[],
  ): Promise<{ path: string; content: null }[]> {
    let paths: readonly string[];
    try {
      ({ paths } = await this.executor.fileList(projectId, branch));
    } catch (error) {
      this.logger.warn(
        `The files of ${branch} in ${projectId} are not listed: ${messageOf(error)}`,
      );
      return [];
    }
    const said = new Set([...rows.map((row) => row.path), ...decided.map((change) => change.path)]);
    // The folders the commit touches are settled above, by what it leaves in them.
    const touched = new Set(rows.map((row) => row.path.slice(0, row.path.lastIndexOf("/") + 1)));
    const candidates = paths.filter(
      (path) =>
        path.endsWith("/.gitkeep") &&
        !said.has(path) &&
        !touched.has(path.slice(0, -".gitkeep".length)) &&
        paths.some(
          (other) => other !== path && other.startsWith(path.slice(0, -".gitkeep".length)),
        ),
    );
    const stale: { path: string; content: null }[] = [];
    for (const keep of candidates) {
      const folder = keep.slice(0, -"/.gitkeep".length);
      try {
        const { entries } = await this.executor.tree(projectId, branch, folder);
        // Only an empty one is the tool's own: one with a text is the project's, and stays.
        if (entries.find((entry) => entry.path === keep)?.size === 0) {
          stale.push({ path: keep, content: null });
        }
      } catch {
        // Gone meanwhile: nothing to take away.
      }
    }
    return stale;
  }

  private unchanged(row: Row) {
    return and(
      this.where(row.projectId, row.branch, row.path),
      sql`${draftsTable.content} is not distinct from ${row.content}`,
      eq(draftsTable.base, row.base),
    );
  }

  private async row(projectId: string, branch: string, path: string) {
    const [row] = await this.db
      .select()
      .from(draftsTable)
      .where(this.where(projectId, branch, path));
    if (!row) throw new ExecutorError(404, "not_found", `No draft of ${path} on ${branch}`);
    return row;
  }

  /**
   * Gives up the drafts behind their branch that hold what it holds, and returns their paths. A
   * commit cut before it removed its drafts leaves them so, each to merge for nothing. One saved
   * again since it was read stays.
   */
  private async giveUpHeld(rows: readonly Row[], current: ReadonlyMap<string, string | null>) {
    const gone = new Set<string>();
    for (const row of rows) {
      const sha = current.get(row.path) ?? null;
      if (sha === row.baseSha || !heldByBranch(row, sha)) continue;
      const deleted = await this.db
        .delete(draftsTable)
        .where(this.unchanged(row))
        .returning({ path: draftsTable.path });
      for (const { path } of deleted) gone.add(path);
    }
    return gone;
  }

  /**
   * The drafts of a branch, each with whether the branch changed its file since it started. Those
   * the branch has caught up with are given up.
   */
  async list(projectId: string, branch: string) {
    await this.repositories.existing(projectId);
    const rows = await this.db
      .select()
      .from(draftsTable)
      .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)))
      // By code point, as git sorts paths: not by the collation of the database.
      .then((found) => found.toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)));
    const status = await this.executor.status(projectId, {
      branch,
      paths: rows.map((row) => row.path),
    });
    const current = new Map(status.files.map((file) => [file.path, file.sha]));
    const gone = await this.giveUpHeld(rows, current);
    return {
      branch,
      head: status.head,
      drafts: rows
        .filter((row) => !gone.has(row.path))
        .map((row) => ({
          path: row.path,
          kind: kindOf(row),
          encoding: row.encoding,
          base: row.base,
          baseSha: row.baseSha,
          updatedAt: row.updatedAt.toISOString(),
          savedBy: row.savedBy,
          stale: (current.get(row.path) ?? null) !== row.baseSha,
          conflicted: row.encoding === "utf-8" && draftConflicts(row.content ?? ""),
        })),
    };
  }

  /**
   * Starts the checks of a branch: with `drafts`, of its drafts over its head, each as it is saved
   * (a deleted file, a binary one); the commit alone otherwise, or when it has none.
   */
  async startChecks(projectId: string, body: z.output<typeof startChecksSchema>) {
    await this.repositories.existing(projectId);
    if (!body.drafts) return this.executor.startChecks(projectId, body.branch);
    const rows = await this.db
      .select({
        path: draftsTable.path,
        content: draftsTable.content,
        encoding: draftsTable.encoding,
        updatedAt: draftsTable.updatedAt,
      })
      .from(draftsTable)
      .where(
        and(
          eq(draftsTable.projectId, projectId),
          eq(draftsTable.branch, body.branch),
          body.paths && inArray(draftsTable.path, body.paths),
        ),
      );
    if (rows.length === 0) return this.executor.startChecks(projectId, body.branch);
    // By code point, as git sorts paths, so the job lists them as the commit would.
    const sorted = rows.toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const savedAt = Math.max(...rows.map((row) => row.updatedAt.getTime()));
    // As the commit will write them: its `format:check` would otherwise fail on a draft the
    // commit formats anyway, a Markdown file written with no final newline for one (test of
    // 2026-12-23: a commit stopped by the checks for a NOTES.md).
    const changes = await this.repositories.formatChanges(
      projectId,
      body.branch,
      sorted.map(({ path, content, encoding }) => ({ path, content, encoding })),
    );
    const job = await this.executor.startChecks(projectId, body.branch, {
      savedAt: new Date(savedAt).toISOString(),
      changes,
    });
    this.checks.keyWarnings.remember(job.id, rows);
    return job;
  }

  /**
   * A search in the files of a branch, as the editor shows them: each draft of the branch in
   * place of its file, a deleted one hiding it. The executor reads and matches (Ctrl Maj F).
   */
  async search(projectId: string, query: RepositorySearch) {
    await this.repositories.existing(projectId);
    const drafts = await this.db
      .select({
        path: draftsTable.path,
        content: draftsTable.content,
        encoding: draftsTable.encoding,
      })
      .from(draftsTable)
      .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, query.branch)));
    return this.executor.search(projectId, {
      ...query,
      // A binary draft hides its file, which the search leaves out as any binary file: its
      // base64 is no text to search.
      drafts: drafts.map(({ path, content, encoding }) => ({
        path,
        content: encoding === "base64" ? null : content,
      })),
    });
  }

  async get(projectId: string, branch: string, path: string, account?: string) {
    await this.repositories.existing(projectId);
    const row = await this.row(projectId, branch, path);
    const [author] =
      row.savedByAccount === null
        ? []
        : await this.db
            .select({ name: accountsTable.name })
            .from(accountsTable)
            .where(eq(accountsTable.id, row.savedByAccount));
    return {
      ...draftOf(row),
      savedByName: author?.name ?? null,
      savedByMe: account !== undefined && row.savedByAccount === account,
    };
  }

  /**
   * Makes the saves of the drafts of a branch wait for each other until the transaction ends: two
   * that both find no draft of a file lock no row, and the later one would write over the other.
   */
  private async oneSaveAtATime(tx: Tx, projectId: string, branch: string) {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`drafts:${projectId}:${branch}`}, 0))`,
    );
  }

  /**
   * Refuses a text typed over a draft that is no longer the one there (`previous`, the
   * `updatedAt` the tool gave it; null, no draft): another tab, or someone else, saved it since,
   * and the last save would win over a text the editor never showed. Locks the draft until the
   * transaction ends, so that no save lands between the check and the write. A draft gone since
   * is no conflict: the text typed makes it again.
   */
  private async refuseChanged(
    tx: Tx,
    projectId: string,
    branch: string,
    path: string,
    previous: string | null | undefined,
    typed?: { content: string | null; encoding: string; ancestor: string | undefined },
  ): Promise<{ content: string; conflicts: number } | undefined> {
    if (previous === undefined) return undefined;
    const [current] = await tx
      .select({
        updatedAt: draftsTable.updatedAt,
        content: draftsTable.content,
        encoding: draftsTable.encoding,
      })
      .from(draftsTable)
      .where(this.where(projectId, branch, path))
      .for("update");
    // Compared as the tool gave it, in milliseconds: the same value read the same way.
    if (!current || (previous !== null && current.updatedAt.getTime() === Date.parse(previous))) {
      return undefined;
    }
    // Saved since, by another tab or someone else (ADR 0034): a text file whose ancestor the page
    // says is merged as git does, theirs and this one; any other save is refused, as the last would
    // win over a text the editor never showed.
    if (
      typed?.ancestor !== undefined &&
      typed.content !== null &&
      typed.encoding === "utf-8" &&
      current.encoding === "utf-8" &&
      current.content !== null
    ) {
      return this.executor.mergeTexts(projectId, {
        ours: typed.content,
        ancestor: typed.ancestor,
        theirs: current.content,
      });
    }
    throw new ExecutorError(
      409,
      "draft_changed",
      `The draft of ${path} on ${branch} was saved since it was read`,
    );
  }

  /**
   * Saves a draft as it is typed: the last save wins, unless it says the draft it was typed over
   * (`previous`), which must still be the one there.
   */
  async save(projectId: string, body: z.output<typeof saveDraftSchema>, account?: string) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, body.branch);
    const { previous, ancestor, savedBy = null, renames, ...typedDraft } = body;
    return this.db.transaction(async (tx) => {
      await this.oneSaveAtATime(tx, projectId, typedDraft.branch);
      const merged = await this.refuseChanged(
        tx,
        projectId,
        typedDraft.branch,
        typedDraft.path,
        previous,
        {
          ...typedDraft,
          ancestor,
        },
      );
      const draft = merged ? { ...typedDraft, content: merged.content } : typedDraft;
      const [held] = await tx
        .select({ renames: draftsTable.renames })
        .from(draftsTable)
        .where(this.where(projectId, draft.branch, draft.path))
        .for("update");
      const known = held?.renames ?? [];
      // By a query: a session whose account is gone by now saves all the same, unnamed.
      const author =
        account === undefined
          ? null
          : sql<
              string | null
            >`(select ${accountsTable.id} from ${accountsTable} where ${accountsTable.id} = ${account})`;
      const [row] = await tx
        .insert(draftsTable)
        .values({
          projectId,
          ...draft,
          savedBy,
          savedByAccount: author,
          renames: composeRenames(known, renames),
        })
        .onConflictDoUpdate({
          target: [draftsTable.projectId, draftsTable.branch, draftsTable.path],
          set: {
            content: draft.content,
            encoding: draft.encoding,
            base: draft.base,
            baseSha: draft.baseSha,
            savedBy,
            savedByAccount: author,
            renames: composeRenames(known, renames),
            updatedAt: sql`now()`,
          },
        })
        .returning();
      return draftOf(row!);
    });
  }

  /**
   * Saves drafts together, all or none: a new element and the files that list it. A draft that
   * creates its file is refused when the branch has the file at its head, or a draft has it: the
   * last save would win, over a file someone else made. One that says the draft it was written
   * over (`previous`) writes that draft again, refused when it was saved since: a module that only
   * a draft adds lists the new element too.
   */
  async saveMany(
    projectId: string,
    body: {
      branch: string;
      /** A null content deletes its file. */
      drafts: (Omit<z.output<typeof saveDraftsSchema>["drafts"][number], "content"> & {
        content: string | null;
      })[];
      /** Drafts given up with the same save, refused when saved since (`previous`). */
      remove?: readonly { path: string; previous: string | null }[];
    },
  ) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, body.branch);
    // A draft written over another one adds no file: its draft has it already.
    const creates = (draft: (typeof body.drafts)[number]) =>
      draft.baseSha === null && (draft.previous ?? null) === null;
    const created = body.drafts.filter(creates).map((draft) => draft.path);
    if (created.length > 0) {
      const status = await this.executor.status(projectId, {
        branch: body.branch,
        paths: created,
      });
      const onBranch = status.files.find((file) => file.sha !== null);
      if (onBranch) {
        throw new ExecutorError(
          409,
          "file_exists",
          `${onBranch.path} is on ${body.branch} already`,
          undefined,
          // The console names it.
          onBranch.path,
        );
      }
    }
    return this.db.transaction(async (tx) => {
      await this.oneSaveAtATime(tx, projectId, body.branch);
      const saved: Draft[] = [];
      for (const { previous, ...draft } of body.drafts) {
        await this.refuseChanged(tx, projectId, body.branch, draft.path, previous);
        const insert = tx.insert(draftsTable).values({ projectId, branch: body.branch, ...draft });
        // A file it creates: none of its drafts may be there, even one saved at the same time.
        const [row] = creates({ ...draft, previous })
          ? await insert.onConflictDoNothing().returning()
          : await insert
              .onConflictDoUpdate({
                target: [draftsTable.projectId, draftsTable.branch, draftsTable.path],
                set: {
                  content: draft.content,
                  encoding: "utf-8",
                  base: draft.base,
                  baseSha: draft.baseSha,
                  savedBy: null,
                  savedByAccount: null,
                  updatedAt: sql`now()`,
                },
              })
              .returning();
        if (!row) {
          // Thrown in the transaction: the drafts saved before it go too.
          throw new ExecutorError(
            409,
            "file_exists",
            `${draft.path} has a draft on ${body.branch} already`,
            undefined,
            draft.path,
          );
        }
        saved.push(draftOf(row));
      }
      for (const { path, previous } of body.remove ?? []) {
        await this.refuseChanged(tx, projectId, body.branch, path, previous);
        await tx.delete(draftsTable).where(this.where(projectId, body.branch, path));
      }
      return { drafts: saved };
    });
  }

  /** Deletes a file as a draft: the drafts moved to `DraftMovesService`, this stays for the callers that hold only this service. */
  async deleteFile(projectId: string, body: z.output<typeof deleteFileSchema>) {
    return this.moves.deleteFile(projectId, body);
  }

  /**
   * The branches drafts are kept on that the repository no longer has: deleted, or renamed, in git
   * or in the tool (ADR 0019). Their drafts would be found nowhere else.
   */
  async gone(projectId: string) {
    await this.repositories.existing(projectId);
    const kept = await this.db
      .select({
        branch: draftsTable.branch,
        files: sql<number>`count(*)::int`,
        updatedAt: sql<Date>`max(${draftsTable.updatedAt})`.mapWith(draftsTable.updatedAt),
      })
      .from(draftsTable)
      .where(eq(draftsTable.projectId, projectId))
      .groupBy(draftsTable.branch);
    if (kept.length === 0) return { branches: [] };
    const workspace = await this.executor.describeWorkspace(projectId);
    const branches = new Set(workspace.branches.map((branch) => branch.name));
    return {
      branches: kept
        .filter((row) => !branches.has(row.branch))
        .map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }))
        // By code point, as git sorts names.
        .toSorted((a, b) => (a.branch < b.branch ? -1 : a.branch > b.branch ? 1 : 0)),
    };
  }

  /**
   * Moves every draft of a branch to another one the repository has, with the commit each was
   * started from: those the branch changed since are merged there, as any draft behind its branch.
   * None moves if the other branch has a draft of one of their files.
   */
  async rebranch(projectId: string, from: string, to: string) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, to);
    const workspace = await this.executor.describeWorkspace(projectId);
    if (!workspace.branches.some((branch) => branch.name === to)) {
      throw new ExecutorError(404, "not_found", `No branch ${to}`);
    }
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select({ branch: draftsTable.branch, path: draftsTable.path })
        .from(draftsTable)
        .where(and(eq(draftsTable.projectId, projectId), inArray(draftsTable.branch, [from, to])))
        .for("update");
      const there = new Set(rows.filter((row) => row.branch === to).map((row) => row.path));
      const both = rows.filter((row) => row.branch === from && there.has(row.path));
      if (both.length > 0) {
        throw new ExecutorError(
          409,
          "file_exists",
          `${to} has a draft of ${both.map((row) => row.path).join(", ")} already`,
        );
      }
      const moved = await tx
        .update(draftsTable)
        .set({ branch: to })
        .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, from)))
        .returning({ path: draftsTable.path });
      return { moved: moved.length };
    });
  }

  /** Gives up every draft of a branch: what « Abandonner » does for a branch that is gone. */
  async discardBranch(projectId: string, branch: string) {
    await this.repositories.existing(projectId);
    await this.db
      .delete(draftsTable)
      .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)));
  }

  /** The texts of the drafts of the manifests, the workspace file and the lockfile of a branch. */
  async packageDrafts(projectId: string, branch: string) {
    return packageDraftsOf(this.db, projectId, branch);
  }

  /** Gives up the drafts of the manifests, the workspace file and the lockfile of a branch. */
  async discardPackageDrafts(projectId: string, branch: string) {
    await this.db
      .delete(draftsTable)
      .where(
        and(
          eq(draftsTable.projectId, projectId),
          eq(draftsTable.branch, branch),
          sql`${draftsTable.path} ~ ${PACKAGE_FILE_SQL}`,
        ),
      );
  }

  /**
   * Saves the files a package change wrote as drafts, all or none and with one date: they are one
   * change, which giving up one of them gives up with the others.
   */
  async savePackageFiles(
    projectId: string,
    branch: string,
    files: readonly { path: string; content: string }[],
    /** The drafts the change was worked out over: one saved since refuses the save (draft_changed). */
    over: readonly { path: string; updatedAt: Date }[],
  ) {
    const held = new Map(over.map((draft) => [draft.path, draft.updatedAt]));
    const status = await this.executor.status(projectId, {
      branch,
      paths: files.map((file) => file.path),
    });
    const onBranch = new Map(status.files.map((file) => [file.path, file.sha]));
    const saved = await this.saveMany(projectId, {
      branch,
      drafts: files.map((file) => ({
        path: file.path,
        content: file.content,
        base: status.head,
        baseSha: onBranch.get(file.path) ?? null,
        // Written over the draft it was worked out from: not a new file, whatever the branch has.
        previous: held.get(file.path)?.toISOString() ?? null,
      })),
    });
    return saved.drafts;
  }

  /**
   * Gives up a draft: the file is as the branch has it. A deletion that is given up takes with it
   * the rewrites it was saved with (the export of a deleted table, an import): « Keep the file »
   * would leave them, and the next commit would drop the table (G1). When other files of the same
   * call stay deleted, the rewrites are made again for those only, so that the file kept is
   * exported and the others are not.
   */
  async discard(projectId: string, branch: string, path: string) {
    await this.repositories.existing(projectId);
    const relock =
      PACKAGE_FILE.test(path) &&
      (await this.packageDrafts(projectId, branch)).some((draft) => draft.path === LOCKFILE);
    await this.discardDraft(projectId, branch, path);
    if (relock) await this.relockPackages(projectId, branch);
  }

  /**
   * A package change given up while another is pending leaves the lockfile of both: it is worked out
   * again over the drafts that are left (ADR 0089). With no manifest left there is no change, and
   * the lockfile and the decisions are given up too. A decision an admin took for a change that
   * stays is taken again by the admin, the scripts being blocked until then.
   */
  private async relockPackages(projectId: string, branch: string) {
    const held = await this.packageDrafts(projectId, branch);
    if (!held.some((draft) => /(?:^|\/)package\.json$/.test(draft.path))) {
      await this.db
        .delete(draftsTable)
        .where(
          and(
            eq(draftsTable.projectId, projectId),
            eq(draftsTable.branch, branch),
            sql`${draftsTable.path} ~ ${PACKAGE_FILE_SQL}`,
          ),
        );
      return;
    }
    const relocked = await this.executor.relockPackages(
      projectId,
      branch,
      held.map(({ path, content }) => ({ path, content })),
    );
    if (relocked.files.length > 0) {
      await this.savePackageFiles(projectId, branch, relocked.files, held);
    }
  }

  private async discardDraft(projectId: string, branch: string, path: string) {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ content: draftsTable.content })
        .from(draftsTable)
        .where(this.where(projectId, branch, path))
        .for("update");
      // The drafts of one call share the transaction's `now()`: the timestamp is compared in SQL,
      // JavaScript would round it to the millisecond. A text typed since has a later one and stays.
      const sameCall = sql`${draftsTable.updatedAt} = (select d.updated_at from drafts d where d.project_id = ${projectId} and d.branch = ${branch} and d.path = ${path})`;
      const siblings = (
        row?.content === null
          ? await tx
              .select({
                path: draftsTable.path,
                content: draftsTable.content,
                baseSha: draftsTable.baseSha,
              })
              .from(draftsTable)
              .where(
                and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch), sameCall),
              )
          : []
      ).filter((sibling) => sibling.path !== path);
      // The files of one package change (same call, same date) are given up together, the
      // authorization of a script with them.
      if (row !== undefined && PACKAGE_FILE.test(path)) {
        await tx
          .delete(draftsTable)
          .where(
            and(
              eq(draftsTable.projectId, projectId),
              eq(draftsTable.branch, branch),
              sameCall,
              sql`${draftsTable.path} ~ ${PACKAGE_FILE_SQL}`,
            ),
          );
      }
      await tx.delete(draftsTable).where(this.where(projectId, branch, path));
      // Alone, it asks nothing of the executor: it is given up even while it does not answer.
      if (siblings.length === 0) return;
      const deleted = siblings.filter((sibling) => sibling.content === null);
      // A file the deletion emptied (a controller it took the last route from) was deleted with
      // it: it comes back with the file kept, with the route.
      const [kept] = await this.stillDeleted(projectId, branch, [path]);
      const emptied: string[] = [];
      for (const sibling of deleted) {
        const text = await this.textOnBranch(projectId, branch, sibling.path);
        if (text !== undefined && afterDeletion(sibling.path, text, kept!).emptied) {
          emptied.push(sibling.path);
        }
      }
      if (emptied.length > 0) {
        await tx
          .delete(draftsTable)
          .where(
            and(
              eq(draftsTable.projectId, projectId),
              eq(draftsTable.branch, branch),
              inArray(draftsTable.path, emptied),
            ),
          );
      }
      // The rewrites are files of the branch (a base blob), as a move's new file (none) is not.
      const rewrites = siblings.filter((s) => s.content !== null && s.baseSha !== null);
      if (rewrites.length === 0) return;
      const stillDeleted = await this.stillDeleted(
        projectId,
        branch,
        deleted.map((sibling) => sibling.path).filter((other) => !emptied.includes(other)),
      );
      for (const rewrite of rewrites) {
        const next = await this.withoutDeleted(projectId, branch, rewrite.path, stillDeleted);
        const where = this.where(projectId, branch, rewrite.path);
        if (next === undefined) await tx.delete(draftsTable).where(where);
        // Its date stays: the call's other deletions are still told by it.
        else
          await tx
            .update(draftsTable)
            .set({ content: next, updatedAt: sql`${draftsTable.updatedAt}` })
            .where(where);
      }
    });
  }

  /** The text of a file at the head of the branch; undefined when it has none to read. */
  private async textOnBranch(projectId: string, branch: string, path: string) {
    return textOnBranch(this.executor, projectId, branch, path);
  }

  /** The files of the branch that stay deleted, as `afterDeletion` reads them. */
  private async stillDeleted(projectId: string, branch: string, paths: readonly string[]) {
    return Promise.all(
      paths.map(async (path) =>
        deletedFile(path, (await this.textOnBranch(projectId, branch, path)) ?? ""),
      ),
    );
  }

  /**
   * The text of `path` on the branch with what creating each of `deleted` wrote in it taken out:
   * what a rewrite saved with the deletions that remain says. Undefined when nothing is left to
   * take out (or the file cannot be read): its draft is given up.
   */
  private async withoutDeleted(
    projectId: string,
    branch: string,
    path: string,
    deleted: readonly DeletedFile[],
  ) {
    const before = await this.textOnBranch(projectId, branch, path);
    if (before === undefined) return undefined;
    let text = before;
    for (const file of deleted) text = afterDeletion(path, text, file).text;
    return text === before ? undefined : text;
  }

  /**
   * Merges a draft with the file at the head of its branch: its base moves to the head. A
   * deletion keeps deleting the file as it is now; a file the branch deleted is created again.
   * The bytes of a binary file are not merged line by line: as a deletion, the draft keeps
   * replacing the file, whatever the branch made of it.
   */
  async merge(projectId: string, branch: string, path: string) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, branch);
    const row = await this.row(projectId, branch, path);
    let content = row.content;
    let conflicts = 0;
    let deleted = false;
    let head: string;
    let sha: string | null;
    if (row.content === null || row.encoding === "base64") {
      const status = await this.executor.status(projectId, { branch, paths: [path] });
      head = status.head;
      sha = status.files[0]?.sha ?? null;
      deleted = sha === null;
      if (sha === null && row.content === null) {
        // The branch deleted it too: nothing left to draft.
        await this.db.delete(draftsTable).where(this.where(projectId, branch, path));
        return {
          conflicts: 0,
          deleted: true,
          draft: { ...draftOf(row), base: head, baseSha: null },
        };
      }
    } else {
      const merged = await this.executor.merge(projectId, {
        branch,
        path,
        base: row.base,
        content: row.content,
      });
      ({ head, sha, conflicts, deleted } = merged);
      content = merged.content;
    }
    const [updated] = await this.db
      .update(draftsTable)
      .set({
        content,
        base: head,
        baseSha: sha,
        savedBy: null,
        savedByAccount: null,
        updatedAt: sql`now()`,
      })
      .where(this.unchanged(row))
      .returning();
    if (!updated) {
      throw new ExecutorError(
        409,
        "branch_moved",
        "The draft changed during the merge: merge it again",
      );
    }
    return { conflicts, deleted, draft: draftOf(updated) };
  }

  /**
   * Commits drafts of a branch on its head, if none is behind the branch nor holds conflict
   * markers; then they go, unless one was saved again meanwhile.
   */
  async commit(
    projectId: string,
    body: z.output<typeof commitDraftsSchema>,
    author: CommitAuthor,
    by: Committer,
  ) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, body.branch);
    const convention = await this.repositories.commitConvention(projectId);
    const problem = commitTitleProblem(body.message, convention);
    if (problem !== undefined) {
      const said = convention.kind === "pattern" ? convention.pattern : undefined;
      throw new ExecutorError(400, "commit_convention", problem, undefined, said);
    }
    const paths = [...new Set(body.paths)];
    const rows = await this.db
      .select()
      .from(draftsTable)
      .where(
        and(
          eq(draftsTable.projectId, projectId),
          eq(draftsTable.branch, body.branch),
          inArray(draftsTable.path, paths),
        ),
      );
    if (rows.length !== paths.length) {
      const known = new Set(rows.map((row) => row.path));
      throw new ExecutorError(
        404,
        "not_found",
        `No draft of ${paths.filter((path) => !known.has(path)).join(", ")}`,
      );
    }
    const conflicted = rows.filter(
      (row) => row.encoding === "utf-8" && draftConflicts(row.content ?? ""),
    );
    if (conflicted.length > 0) {
      throw new ExecutorError(
        409,
        "draft_conflicts",
        `Conflicts to settle in ${conflicted.map((row) => row.path).join(", ")}`,
      );
    }
    const status = await this.executor.status(projectId, { branch: body.branch, paths });
    const current = new Map(status.files.map((file) => [file.path, file.sha]));
    const stale = rows.filter((row) => (current.get(row.path) ?? null) !== row.baseSha);
    if (stale.length > 0) {
      throw new ExecutorError(
        409,
        "draft_stale",
        `The branch changed ${stale.map((row) => row.path).join(", ")} since: merge first`,
      );
    }
    await this.checks.refuseIgnored(projectId, body.branch, rows, current);
    await this.checks.refuseScriptAllowance(projectId, body.branch, rows, by.admin);
    await this.checks.checkExtensionCommit(projectId, body.branch, paths);
    const lockfileChecked = await this.checks.checkPackageCommit(projectId, body.branch, paths);
    await this.checks.refuseWarnings(projectId, body, rows, { commit: status.head, by });
    // The empty `.gitkeep` that « Nouveau dossier » writes holds a folder git would not keep: once
    // the commit adds another file under that folder, it holds nothing, and it went in all the
    // same (test of 2026-12-13, J41). Left out, its draft is given up with the others.
    const kept = rows.filter((row) => !holdsOnlyAFolder(row, rows));
    const onBranch = (path: string) => this.textOnBranch(projectId, body.branch, path);
    const runs = await keptRuns(onBranch, kept, this.logger);
    const withRuns = new Set(runs.map((change) => change.path));
    const keepers = await this.gitkeepChanges(projectId, body.branch, kept);
    const result = await this.repositories.commit(projectId, {
      branch: body.branch,
      parent: status.head,
      message: body.message,
      author,
      // A text goes as the project formats it; the executor reads a text when nothing says
      // otherwise.
      changes: [
        ...(await this.repositories.formatChanges(projectId, body.branch, [
          ...kept
            .filter((row) => !withRuns.has(row.path))
            .map((row) => ({
              path: row.path,
              content: row.content,
              ...(row.encoding === "base64" && { encoding: "base64" as const }),
            })),
          ...runs,
        ])),
        ...keepers,
      ],
    });
    // What was saved again during the commit stays a draft, behind the branch now.
    await this.db.transaction(async (tx) => {
      for (const row of rows) {
        await tx.delete(draftsTable).where(this.unchanged(row));
      }
    });
    await this.branchCommits.follow(projectId, {
      branch: body.branch,
      commit: result.commit,
      paths: [...new Set([...rows.map((row) => row.path), ...withRuns])],
      renames: rows.flatMap((row) => row.renames),
      lockfileChecked,
    });
    return {
      ...result,
      committed: [...new Set([...kept.map((row) => row.path), ...withRuns])].toSorted(),
    };
  }
}

/**
 * Whether `row` adds the empty `.gitkeep` of a folder that another file added by the same commit
 * holds already: a `.gitkeep` written by hand, with a text, is the project's own and goes.
 */
function holdsOnlyAFolder(row: Row, rows: readonly Row[]) {
  if (row.baseSha !== null || row.content !== "" || !row.path.endsWith("/.gitkeep")) return false;
  const folder = row.path.slice(0, -".gitkeep".length);
  return rows.some(
    (other) =>
      other !== row &&
      other.baseSha === null &&
      other.content !== null &&
      other.path.startsWith(folder),
  );
}
