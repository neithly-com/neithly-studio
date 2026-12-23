import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  applicationsTable,
  type Db,
  deploymentsTable,
  environmentsTable,
  projectsTable,
  repositoriesTable,
} from "@repo/db";
import { ExtensionStore } from "@repo/extensions/store";
import {
  type Application,
  type ApplicationsRead,
  type createApplicationSchema,
  type CreatedApplication,
  MAX_APPLICATIONS,
  type UnrecognisedFolder,
  type RepositoryTree,
  servesAdmin,
} from "@repo/schemas";
import { and, asc, eq } from "drizzle-orm";
import type { z } from "zod";

import { DB } from "#src/database";
import { isUniqueViolation } from "#src/postgres-errors";
import { DraftsService } from "#src/projects/branches/drafts.service";
import { shownFiles } from "#src/projects/branches/shown-files";
import { DevService } from "#src/projects/dev/dev.service";
import { type FolderRead, readFolder } from "#src/projects/repository/application-folders";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";
import { refuse } from "#src/refusals";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Row = typeof applicationsTable.$inferSelect;

export function applicationOf(row: Row): Application {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    type: row.type,
    group: row.group,
    missingSince: row.missingSince?.toISOString() ?? null,
    upcoming: row.upcoming,
  };
}

/** The kind of each row whose folder reads as an application, by its id: its code says it. */
function kindsOf(rows: readonly Row[], folders: readonly FolderRead[]) {
  const bySlug = new Map(
    folders.flatMap((folder) => ("kind" in folder ? [[folder.folder, folder.kind] as const] : [])),
  );
  return Object.fromEntries(
    rows.flatMap((row) => {
      const kind = bySlug.get(row.slug);
      return kind === undefined ? [] : [[row.id, kind]];
    }),
  );
}

/** The first of `name`, `name 2`, `name 3`… no other application of the project has. */
function freeName(name: string, taken: ReadonlySet<string>) {
  let free = name;
  for (let n = 2; taken.has(free); n += 1) free = `${name} ${n}`;
  return free;
}

/**
 * The folders of several branches, each once: as the first branch that has an application there
 * says it, or the first that has the folder.
 */
function together(branches: FolderRead[][]) {
  const folders = new Map<string, FolderRead>();
  for (const read of branches.flat()) {
    const kept = folders.get(read.folder);
    if (!kept || ("reason" in kept && !("reason" in read))) folders.set(read.folder, read);
  }
  return [...folders.values()];
}

/** The folders of a project as last read, and the branches they are on. */
interface ProjectFolders {
  branch: string;
  devBranch: string | null;
  folders: FolderRead[];
}

/**
 * The applications of a project are the folders `apps/*` of the default branch of its repository
 * (ADR 0020), and of the branch Dev runs: one made there runs in Dev before it is merged (test of
 * 2026-12-16, N3). Each read takes them again, and the rows follow: a new folder that reads as an
 * application takes a row, named after it; a row whose folder is gone, or no longer reads as one,
 * stays with its addresses and keys, said missing, until the settings delete it.
 */
@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);
  /**
   * The folders last read of each project, by the head of the branch they were read at: read
   * again only once a branch moves.
   */
  private readonly lastRead = new Map<string, Map<string, FolderRead[]>>();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(DevService) private readonly dev: DevService,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(DraftsService) private readonly drafts: DraftsService,
    @Inject(ExtensionStore) private readonly extensions: ExtensionStore,
  ) {}

  private async rows(db: Db | Tx, projectId: string) {
    return db
      .select()
      .from(applicationsTable)
      .where(eq(applicationsTable.projectId, projectId))
      .orderBy(asc(applicationsTable.createdAt), asc(applicationsTable.id));
  }

  /**
   * What `apps/` holds on a branch, each folder by its `package.json`: none on a branch without
   * `apps/`. Files beside the folders are not applications.
   */
  private async foldersOf(projectId: string, branch: string): Promise<FolderRead[]> {
    let tree: RepositoryTree;
    try {
      tree = await this.executor.tree(projectId, branch, "apps");
    } catch (error) {
      if (error instanceof ExecutorError && error.problem === "not_found") return [];
      throw error;
    }
    const folders = await Promise.all(
      tree.entries.map(async (entry): Promise<FolderRead | undefined> => {
        if (entry.type === "submodule") return { folder: entry.name, reason: "submodule" };
        if (entry.type === "symlink") return { folder: entry.name, reason: "symlink" };
        if (entry.type !== "folder") return undefined;
        let manifest: string | null = null;
        try {
          const file = await this.executor.file(projectId, branch, `${entry.path}/package.json`);
          // Bytes that are not text read as no JSON.
          manifest = file.content ?? "";
        } catch (error) {
          if (!(error instanceof ExecutorError && error.problem === "not_found")) throw error;
        }
        return readFolder(entry.name, manifest, this.extensions.read().kinds);
      }),
    );
    return folders.filter((folder) => folder !== undefined);
  }

  /**
   * The folders of the branch Dev runs and of the default branch, those last read while its head
   * has not moved. Dev's first: what it says of a folder is what runs there.
   */
  private async readBranches(projectId: string): Promise<ProjectFolders> {
    const [workspace, dev] = await Promise.all([
      this.executor.describeWorkspace(projectId),
      this.dev.branchOf(projectId),
    ]);
    const branch = workspace.defaultBranch;
    // A branch with no commit yet has no folder, and Dev makes its own at its first deploy.
    const headOf = (name: string | undefined) =>
      workspace.branches.find((candidate) => candidate.name === name)?.head;
    const before = this.lastRead.get(projectId);
    const read = new Map<string, FolderRead[]>();
    for (const name of new Set([dev, branch])) {
      const head = headOf(name);
      if (name === undefined || head === undefined || read.has(head)) continue;
      read.set(head, before?.get(head) ?? (await this.foldersOf(projectId, name)));
    }
    this.lastRead.set(projectId, read);
    return {
      branch,
      devBranch: dev !== undefined && dev !== branch && headOf(dev) !== undefined ? dev : null,
      folders: together([...read.values()]),
    };
  }

  /**
   * Makes the rows follow the folders, under the lock of the project, as the writes that read its
   * applications take it. Says whether a row changed, and which folders are not applications.
   */
  private async follow(tx: Tx, projectId: string, folders: FolderRead[]) {
    await lockProject(tx, projectId);
    const rows = await this.rows(tx, projectId);
    const bySlug = new Map(rows.map((row) => [row.slug, row]));
    const names = new Set(rows.map((row) => row.name));
    const unrecognised: UnrecognisedFolder[] = [];
    const found = new Set<string>();
    let count = rows.length;
    let changed = false;
    let apis = false;
    const now = new Date();
    for (const folder of folders) {
      if ("reason" in folder) {
        unrecognised.push({ folder: folder.folder, reason: folder.reason });
        continue;
      }
      const row = bySlug.get(folder.folder);
      if (row) {
        found.add(row.id);
        // Its folder back, or there at last, or of another type now: the row follows its code.
        if (row.missingSince !== null || row.type !== folder.type) {
          await tx
            .update(applicationsTable)
            .set({ missingSince: null, upcoming: false, type: folder.type })
            .where(eq(applicationsTable.id, row.id));
          changed = true;
          apis ||= servesAdmin(row) || servesAdmin(folder);
        }
        continue;
      }
      if (count >= MAX_APPLICATIONS) {
        unrecognised.push({ folder: folder.folder, reason: "full" });
        continue;
      }
      const name = freeName(folder.folder, names);
      names.add(name);
      await tx
        .insert(applicationsTable)
        .values({ projectId, slug: folder.folder, name, type: folder.type });
      count += 1;
      changed = true;
      apis ||= servesAdmin(folder);
    }
    for (const row of rows) {
      if (found.has(row.id) || row.missingSince !== null) continue;
      await tx
        .update(applicationsTable)
        .set({ missingSince: now })
        .where(eq(applicationsTable.id, row.id));
      changed = true;
      apis ||= servesAdmin(row);
    }
    return {
      changed,
      apis,
      unrecognised: unrecognised.toSorted((a, b) => a.folder.localeCompare(b.folder)),
    };
  }

  /**
   * Reads the folders `apps/*` again, and makes the rows follow them. With no repository yet, or no
   * executor answering, the applications are as last read, and the problem says why.
   */
  async read(projectId: string): Promise<ApplicationsRead> {
    const [project] = await this.db
      .select({ id: projectsTable.id, repository: repositoriesTable.projectId })
      .from(projectsTable)
      .leftJoin(repositoriesTable, eq(repositoriesTable.projectId, projectsTable.id))
      .where(eq(projectsTable.id, projectId));
    if (!project) throw refuse.notFound("no_such_project", "No such project");
    const asLastRead = async (problem: ApplicationsRead["problem"]): Promise<ApplicationsRead> => ({
      branch: null,
      devBranch: null,
      problem,
      changed: false,
      applications: (await this.rows(this.db, projectId)).map(applicationOf),
      kinds: {},
      unrecognised: [],
    });
    if (project.repository === null) return asLastRead("no_repository");
    let read: ProjectFolders;
    try {
      read = await this.readBranches(projectId);
    } catch (error) {
      if (
        error instanceof ExecutorError &&
        (error.problem === "executor_unavailable" || error.problem === "not_found")
      ) {
        this.logger.warn(`The applications of ${projectId} not read: ${error.message}`);
        return asLastRead("executor_unavailable");
      }
      throw error;
    }
    const { changed, apis, unrecognised, rows } = await this.db.transaction(async (tx) => {
      const followed = await this.follow(tx, projectId, read.folders);
      return { ...followed, rows: await this.rows(tx, projectId) };
    });
    // Dev runs each API read: one more, or one less now.
    if (apis) this.dev.inBackground(projectId, () => this.dev.redeploy(projectId));
    return {
      branch: read.branch,
      devBranch: read.devBranch,
      problem: null,
      changed,
      applications: rows.map(applicationOf),
      kinds: kindsOf(rows, read.folders),
      unrecognised,
    };
  }

  /**
   * A new application (F-application-nouvelle): its row, « À venir » until the default branch, or
   * Dev's, has its folder, and the files of its folder, made from the model of its kind, as drafts of
   * its branch, all or none. Its tests run after those of the applications the branch has.
   */
  async create(
    projectId: string,
    body: z.output<typeof createApplicationSchema>,
  ): Promise<CreatedApplication> {
    await this.repositories.existing(projectId);
    const workspace = await this.executor.describeWorkspace(projectId);
    const head = workspace.branches.find((branch) => branch.name === body.branch)?.head;
    if (head === undefined) {
      throw new ExecutorError(404, "not_found", `No branch ${body.branch} with a commit`);
    }
    const folders = await this.foldersOf(projectId, body.branch);
    if (folders.some((folder) => folder.folder === body.slug)) {
      throw new ExecutorError(409, "file_exists", `apps/${body.slug} is on ${body.branch} already`);
    }
    const files = await this.repositories.applicationFiles(
      projectId,
      { id: body.slug, port: body.port, kind: body.kind },
      folders.flatMap((folder) => ("type" in folder ? [folder.folder] : [])),
      {
        branch: body.branch,
        read: await shownFiles(this.db, this.executor, { projectId, branch: body.branch, head }),
      },
    );
    const row = await this.db.transaction(async (tx) => {
      await lockProject(tx, projectId);
      const rows = await this.rows(tx, projectId);
      if (rows.length >= MAX_APPLICATIONS) {
        throw refuse.conflict(
          "applications_limit",
          `The project has ${MAX_APPLICATIONS} applications already`,
          { max: MAX_APPLICATIONS },
        );
      }
      if (rows.some((candidate) => candidate.name === body.name)) {
        throw refuse.conflict(
          "application_name_taken",
          `The project has an application named ${body.name}`,
          { name: body.name },
        );
      }
      if (rows.some((candidate) => candidate.slug === body.slug)) {
        throw refuse.conflict(
          "application_slug_taken",
          `The project has an application whose identifier is ${body.slug}`,
          { slug: body.slug },
        );
      }
      try {
        const [inserted] = await tx
          .insert(applicationsTable)
          .values({
            projectId,
            slug: body.slug,
            name: body.name,
            type: body.type,
            upcoming: true,
            missingSince: new Date(),
          })
          .returning();
        return inserted!;
      } catch (error) {
        // A rename, which takes no lock, gave the name meanwhile.
        if (isUniqueViolation(error, "applications_project_id_name_index")) {
          throw refuse.conflict(
            "application_name_taken",
            `The project has an application named ${body.name}`,
            { name: body.name },
          );
        }
        throw error;
      }
    });
    try {
      await this.drafts.saveMany(projectId, {
        branch: body.branch,
        drafts: files.map((file) => ({ base: head, ...file })),
      });
    } catch (error) {
      // Its files refused (a protected branch, a draft there already): no row either.
      await this.db.delete(applicationsTable).where(eq(applicationsTable.id, row.id));
      throw error;
    }
    return { application: applicationOf(row), files: files.map(({ path }) => path) };
  }

  /**
   * Deletes an application whose folder is on none of the branches read, read again first: every
   * environment forgets its address and its key. One whose folder is there would come back at the
   * next read, without them: a 409. Without a repository, none has a folder.
   */
  async remove(projectId: string, applicationId: string, { isAdmin }: { isAdmin: boolean }) {
    const read = await this.read(projectId);
    const application = read.applications.find((candidate) => candidate.id === applicationId);
    if (!application)
      throw refuse.notFound("no_such_application", "No such application in this project");
    if (application.missingSince === null && read.problem !== "no_repository") {
      throw refuse.conflict(
        "application_folder_exists",
        `The repository has its folder apps/${application.slug}: delete the folder first`,
        { slug: application.slug },
      );
    }
    // Dev no longer runs it since its folder went, and has nothing to deploy again.
    const [deleted] = await this.db.transaction(async (tx) => {
      await lockProject(tx, projectId);
      // Removing it forgets its address and key in Production, which only an admin changes.
      if (!isAdmin && (await deployedInProduction(tx, projectId, applicationId))) {
        throw refuse.forbidden("admin_only", "Only an admin may do this");
      }
      return tx
        .delete(applicationsTable)
        .where(
          and(eq(applicationsTable.id, applicationId), eq(applicationsTable.projectId, projectId)),
        )
        .returning({ id: applicationsTable.id });
    });
    if (!deleted)
      throw refuse.notFound("no_such_application", "No such application in this project");
  }
}

async function deployedInProduction(tx: Tx, projectId: string, applicationId: string) {
  const rows = await tx
    .select({ id: environmentsTable.id })
    .from(deploymentsTable)
    .innerJoin(environmentsTable, eq(environmentsTable.id, deploymentsTable.environmentId))
    .where(
      and(
        eq(environmentsTable.projectId, projectId),
        eq(environmentsTable.slug, "production"),
        eq(deploymentsTable.applicationId, applicationId),
      ),
    );
  return rows.length > 0;
}

async function lockProject(tx: Tx, projectId: string) {
  const [project] = await tx
    .select({ id: projectsTable.id })
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId))
    .for("update");
  if (!project) throw refuse.notFound("no_such_project", "No such project");
}
