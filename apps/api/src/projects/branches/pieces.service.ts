import { Inject, Injectable } from "@nestjs/common";
import { applicationsTable, type Db, draftsTable, projectsTable } from "@repo/db";
import { SDK_FOLDER } from "@repo/extensions/apply";
import { type Piece, projectName } from "@repo/generator";
import type { addPieceSchema } from "@repo/schemas";
import { and, asc, eq } from "drizzle-orm";
import type { z } from "zod";

import { DB } from "#src/database";
import { sdkFiles } from "#src/extensions/sdk-files";
import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import { DraftsService } from "#src/projects/branches/drafts.service";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { PIECE_MARKS, RepositoryService } from "#src/projects/repository/repository.service";

/** What the editor shows of a file: its draft, or the file of the branch. */
interface Shown {
  content: string;
  base: string;
  baseSha: string | null;
  previous: string | null;
}

const SCHEMA = "packages/db/src/schema.ts";
const ENGINE_EXPORT = 'export * from "@repo/workflow/tables";';
const USERS_EXPORT = 'export * from "./tables/auth-users.table";';
const DEFAULT_PORT = 3000;

const isMissing = (error: unknown) =>
  error instanceof ExecutorError && error.problem === "not_found";

/**
 * The schema of the database when the engine comes and the project has tables: the export of the
 * engine's added after them. A merge of the two texts would conflict, as both write the same line.
 */
function withEngineTables(current: string, after: string) {
  if (current.includes(ENGINE_EXPORT)) return current;
  const lines = after.split("\n");
  // The line the generator writes above it, which says whose tables these are.
  const comment = lines[lines.indexOf(ENGINE_EXPORT) - 1];
  const kept = current.replace(/^export \{\};\n?/m, "").trimEnd();
  return `${kept}\n${comment}\n${ENGINE_EXPORT}\n`;
}

const changedSince = (path: string) =>
  new ExecutorError(
    409,
    "file_exists",
    `${path} was changed since the tool wrote it: the piece cannot be added to it`,
    undefined,
    // The console names it.
    path,
  );

/**
 * The schema of the database when the signed-in users come and the project has tables (ADR 0069):
 * theirs exported after them, for the same reason, with the comment the generator writes above it.
 */
function withUsersTable(current: string, after: string) {
  if (current.includes(USERS_EXPORT)) return current;
  const lines = after.split("\n");
  const at = lines.indexOf(USERS_EXPORT);
  const added = lines.slice(at - 1, at + 1);
  const kept = current.split("\n").filter((line) => line !== "export {};");
  const last = kept.findLastIndex((line) => line.includes(' from "./tables/'));
  // With no table, after the comment at the top of the file.
  kept.splice(last === -1 ? 1 : last + 1, 0, ...added);
  return kept.join("\n");
}

/**
 * Adds to a branch the database, the engine or the signed-in users it lacks (ADR 0025), as drafts, all or none: the
 * files of the piece, and its share of those the project has, merged with what was changed there.
 */
@Injectable()
export class PiecesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(DraftsService) private readonly drafts: DraftsService,
    @Inject(BranchCommits) private readonly branchCommits: BranchCommits,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
  ) {}

  async add(projectId: string, { branch, piece }: z.output<typeof addPieceSchema>) {
    await this.repositories.existing(projectId);
    await this.branchCommits.refuseProtected(projectId, branch);
    const { branches } = await this.executor.describeWorkspace(projectId);
    const head = branches.find((known) => known.name === branch)?.head;
    if (head === undefined) {
      throw new ExecutorError(404, "not_found", `No branch ${branch} with a commit`);
    }
    const read = await this.reader(projectId, branch, head);
    const present: Piece[] = [];
    for (const [known, path] of PIECE_MARKS) {
      if (await read(path)) present.push(known);
    }
    if (present.includes(piece)) return { files: [] };
    const apps = await this.apps(projectId, branch, read);
    if (piece === "engine" && apps.length === 0) {
      throw new ExecutorError(409, "invalid", "The workflow engine needs an API: add one first");
    }
    if (piece === "users" && apps.length === 0) {
      throw new ExecutorError(409, "invalid", "Signed-in users need an API: add one first");
    }
    const title = await this.title(projectId, read);
    const before = await this.repositories.filesOf(title, apps, present);
    const after = await this.repositories.filesOf(title, apps, [...present, piece]);

    const drafts: {
      path: string;
      content: string | null;
      base: string;
      baseSha: string | null;
      previous?: string | null;
    }[] = [];
    for (const [path, content] of after) {
      const then = before.get(path);
      if (then === content) continue;
      const now = await read(path);
      if (!now) {
        // A file the project had and removed stays removed.
        if (then === undefined) drafts.push({ path, content, base: head, baseSha: null });
        continue;
      }
      const merged = await this.merged(projectId, piece, path, now.content, then, content);
      if (merged !== now.content) drafts.push({ ...now, path, content: merged });
    }
    // What only a project without the piece holds, such as the admin API with no engine.
    const givenUp: string[] = [];
    for (const [path, then] of before) {
      if (after.has(path)) continue;
      const now = await read(path);
      if (now?.content !== then) continue;
      // One only a draft adds is given up: the branch has no file to delete.
      if (now.baseSha === null) givenUp.push(path);
      else drafts.push({ ...now, path, content: null });
    }
    if (piece === "users") drafts.push(...(await this.runtime(projectId, branch, head, read)));
    await this.drafts.saveMany(projectId, { branch, drafts });
    await this.record(projectId, branch, title, apps, present, piece);
    for (const path of givenUp) {
      await this.drafts.discard(projectId, branch, path);
    }
    return { files: drafts.map((draft) => draft.path).toSorted() };
  }

  /** What the piece brought, as an update of the code of the tool writes it. */
  private async record(
    projectId: string,
    branch: string,
    title: string,
    apps: readonly { id: string; port: number }[],
    present: readonly Piece[],
    piece: Piece,
  ) {
    const [then, now] = await Promise.all(
      [present, [...present, piece]].map((pieces) =>
        this.repositories.toolFiles(title, apps, pieces),
      ),
    );
    const before = new Map(then!.map((file) => [file.path, file.content]));
    await this.repositories.recordToolAdditions(
      projectId,
      branch,
      now!.flatMap(({ path, content }) =>
        before.get(path) === content ? [] : [{ path, content, before: before.get(path) }],
      ),
    );
  }

  /**
   * The runtime of the extensions as the tool has it today, where the project has one: the guard of
   * the signed-in users asks it who calls, which one made before it cannot say (ADR 0069).
   */
  private async runtime(
    projectId: string,
    branch: string,
    head: string,
    read: (path: string) => Promise<Shown | undefined>,
  ) {
    if (!(await read(`${SDK_FOLDER}/package.json`))) return [];
    const files = await Promise.all(
      sdkFiles().map(async (file) => {
        const path = `${SDK_FOLDER}/${file.path}`;
        const { content } = await this.repositories.format(projectId, {
          branch,
          path,
          content: file.content,
        });
        const now = await read(path);
        if (now?.content === content) return [];
        return [{ ...(now ?? { base: head, baseSha: null }), path, content }];
      }),
    );
    return files.flat();
  }

  private async merged(
    projectId: string,
    piece: Piece,
    path: string,
    current: string,
    before: string | undefined,
    after: string,
  ) {
    if (current === after) return current;
    if (before !== undefined) {
      if (current === before) return after;
      if (path === SCHEMA) {
        return piece === "users"
          ? withUsersTable(current, after)
          : withEngineTables(current, after);
      }
      const merge = await this.executor.mergeTexts(projectId, {
        ours: current,
        ancestor: before,
        theirs: after,
      });
      if (merge.conflicts === 0) return merge.content;
      // The README is the project's own: its text stays.
      if (path === "README.md") return current;
    }
    throw changedSince(path);
  }

  private async reader(projectId: string, branch: string, head: string) {
    const rows = await this.db
      .select()
      .from(draftsTable)
      .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)));
    const byPath = new Map(rows.map((row) => [row.path, row]));
    return async (path: string): Promise<Shown | undefined> => {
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
        const file = await this.executor.file(projectId, branch, path, head);
        return file.content === null
          ? undefined
          : { content: file.content, base: head, baseSha: file.sha, previous: null };
      } catch (error) {
        if (isMissing(error)) return undefined;
        throw error;
      }
    };
  }

  /** The APIs the tool wrote on the branch, committed or not, the first declared first. */
  private async apps(
    projectId: string,
    branch: string,
    read: (path: string) => Promise<Shown | undefined>,
  ) {
    let committed: string[] = [];
    try {
      const { entries } = await this.executor.tree(projectId, branch, "apps");
      committed = entries.flatMap((entry) => (entry.type === "folder" ? [entry.name] : []));
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
    const drafted = await this.db
      .select({ path: draftsTable.path })
      .from(draftsTable)
      .where(and(eq(draftsTable.projectId, projectId), eq(draftsTable.branch, branch)));
    const folders = new Set([
      ...committed,
      ...drafted.flatMap(({ path }) => /^apps\/([^/]+)\//.exec(path)?.[1] ?? []),
    ]);
    const declared = await this.db
      .select({ slug: applicationsTable.slug })
      .from(applicationsTable)
      .where(eq(applicationsTable.projectId, projectId))
      .orderBy(asc(applicationsTable.createdAt), asc(applicationsTable.id));
    const rank = (folder: string) => {
      const at = declared.findIndex(({ slug }) => slug === folder);
      return at === -1 ? declared.length : at;
    };
    const apps: { id: string; port: number }[] = [];
    for (const id of [...folders].toSorted((a, b) => rank(a) - rank(b) || a.localeCompare(b))) {
      if (!(await read(`apps/${id}/src/admin/admin.module.ts`))) continue;
      const env = await read(`apps/${id}/.env.example`);
      apps.push({
        id,
        port: Number(/^PORT=(\d+)\s*$/m.exec(env?.content ?? "")?.[1] ?? DEFAULT_PORT),
      });
    }
    return apps;
  }

  /** The name the tool gave the monorepo, which the volumes of its databases take. */
  private async title(projectId: string, read: (path: string) => Promise<Shown | undefined>) {
    const manifest = await read("package.json");
    const { name } = JSON.parse(manifest?.content ?? "{}") as { name?: string };
    const readme = await read("README.md");
    const heading = /^# (.+)$/m.exec(readme?.content ?? "")?.[1]?.trim() ?? "";
    if (name !== undefined && projectName(heading) === name) return heading;
    if (name !== undefined) return name;
    const [project] = await this.db
      .select({ slug: projectsTable.slug })
      .from(projectsTable)
      .where(eq(projectsTable.id, projectId));
    return project!.slug;
  }
}
