import { Inject, Injectable, Logger } from "@nestjs/common";
import { projectName } from "@repo/generator";
import {
  hasConflictMarks,
  type RepositoryTree,
  type ToolCode,
  TOOL_SIDE,
  type toolCodeConflictQuerySchema,
  type updateToolCodeSchema,
} from "@repo/schemas";
import type { z } from "zod";

import { bestEffort } from "#src/projects/background";
import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import type { CommitAuthor } from "#src/projects/repository/commit-author";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import {
  PLATFORM_AUTHOR,
  RepositoryService,
  STARTER_MESSAGE,
} from "#src/projects/repository/repository.service";

/** The commit of what the tool writes: the next update is known by it in the history. */
export const TOOL_MESSAGE = "chore: code of the tool";
/** Of what it wrote before, for the applications added since the last one. */
const BEFORE_MESSAGE = "chore: code of the tool, before its update";
const UPDATE_MESSAGE = "chore: update the code of the tool";

/**
 * The subjects that tell the code of the tool in the history of a project: the French ones are
 * those of the projects made before the tool spoke English.
 */
const SUBJECTS = [
  TOOL_MESSAGE,
  STARTER_MESSAGE,
  "chore: code de l'outil",
  "chore: monorepo de départ",
];

/** Flat: `tool/…` has no place in a repository with a branch named `tool`. */
const UPDATE_BRANCH = "tool-update";
/** The names tried, for a branch made meanwhile under the one that was free. */
const NAME_ATTEMPTS = 5;

/** Where a generated API listens, when its folder no longer says it. */
const DEFAULT_PORT = 3000;

/** The pushes the server turned down or the branch it moved on: the tool takes its branches. */
const REMOTE_REFUSALS = new Set(["remote_moved", "remote_refused"]);

const isMissing = (error: unknown) =>
  error instanceof ExecutorError && error.problem === "not_found";

/**
 * The code the tool wrote in a project, brought up to date (ADR 0030, K2): what it writes today is
 * merged with what the project made of what it wrote last, on a branch of its own, which is merged
 * into the branch it was asked for like any other (ADR 0048). Nothing changes before someone does.
 */
@Injectable()
export class ToolCodeService {
  private readonly logger = new Logger(ToolCodeService.name);

  constructor(
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(BranchCommits) private readonly branchCommits: BranchCommits,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
  ) {}

  /** What an update of a branch would change, and the conflicts to settle first. */
  async read(projectId: string, branch: string): Promise<ToolCode> {
    await this.repositories.existing(projectId);
    const found = await this.executor.toolCode(projectId, {
      branch,
      email: PLATFORM_AUTHOR.email,
      subjects: SUBJECTS,
    });
    if (found.commit === null) {
      return {
        state: "foreign",
        branch,
        head: found.head,
        since: null,
        merge: null,
        files: { total: 0, items: [] },
        conflicts: [],
      };
    }
    const title = await this.titleAt(projectId, branch, found.commit);
    const apps = await this.appsOf(projectId, branch, found.apps);
    const pieces = await this.repositories.piecesOn(projectId, branch);
    const [first] = found.apps;
    // What the tool wrote for an application added since is worked out from one it had then.
    const model =
      first !== undefined && apps.some((app) => !found.apps.includes(app.id))
        ? {
            app: first,
            files: (
              await this.repositories.toolFiles(title, [{ id: first, port: DEFAULT_PORT }], pieces)
            ).filter((file) => file.path.startsWith(`apps/${first}/`)),
          }
        : undefined;
    const prepared = await this.executor.prepareToolCode(projectId, {
      branch,
      commit: found.commit,
      apps: apps.map((app) => app.id),
      files: await this.repositories.toolFiles(title, apps, pieces),
      ...(model ? { model } : {}),
      message: TOOL_MESSAGE,
      baseMessage: BEFORE_MESSAGE,
      author: PLATFORM_AUTHOR,
    });
    const { head, base, update, files, conflicts } = prepared;
    const paths = [...files.items, ...conflicts].map((file) => file.path);
    const outdated = paths.length > 0;
    return {
      state: outdated ? "outdated" : "up_to_date",
      branch,
      head,
      since: found.since,
      merge: outdated ? { base, update } : null,
      files,
      conflicts,
    };
  }

  /** A file both changed: its text in the project and in what the tool writes. */
  async conflict(projectId: string, query: z.output<typeof toolCodeConflictQuerySchema>) {
    await this.repositories.existing(projectId);
    const { branch, ...file } = query;
    return this.executor.toolCodeConflict(projectId, {
      ...file,
      source: branch,
      target: TOOL_SIDE,
    });
  }

  /**
   * Makes the branch of the update, every conflict as chosen. The merge into the branch asked for is
   * the person's, from the editor.
   */
  async update(
    projectId: string,
    body: z.output<typeof updateToolCodeSchema>,
    author: CommitAuthor,
  ) {
    await this.repositories.existing(projectId);
    const marked = body.files.filter(
      (file) => "content" in file && hasConflictMarks(file.content, body.branch, TOOL_SIDE),
    );
    if (marked.length > 0) {
      throw new ExecutorError(
        409,
        "merge_conflict",
        "Conflict marks are left",
        marked.map((file) => file.path),
      );
    }
    const made = await this.makeBranch(projectId, body, author);
    await this.branchCommits.follow(projectId, {
      branch: made.name,
      commit: made.commit,
      paths: made.paths,
    });
    return { branch: made.name, commit: made.commit };
  }

  private async makeBranch(
    projectId: string,
    body: z.output<typeof updateToolCodeSchema>,
    author: CommitAuthor,
  ) {
    for (let attempt = 1; ; attempt++) {
      const { branches } = await this.executor.describeWorkspace(projectId);
      const taken = new Set(branches.map((branch) => branch.name));
      let name = UPDATE_BRANCH;
      for (let next = 2; taken.has(name); next++) name = `${UPDATE_BRANCH}-${next}`;
      try {
        return await this.repositories.updateToolCode(projectId, {
          ...body,
          author,
          name,
          label: TOOL_SIDE,
          message: UPDATE_MESSAGE,
        });
      } catch (error) {
        if (!(error instanceof ExecutorError)) throw error;
        if (error.problem === "branch_exists" && attempt < NAME_ATTEMPTS) continue;
        if (REMOTE_REFUSALS.has(error.problem)) {
          await bestEffort(this.logger, `Branches of ${projectId} not fetched`, () =>
            this.repositories.fetch(projectId),
          );
        }
        throw error;
      }
    }
  }

  /**
   * The name the tool gave the monorepo: the title of its README, as it wrote it, or the name of
   * its package. Not that of the project today: renamed since, it would rename the volumes of the
   * databases of its developers with its `compose.yaml`.
   */
  private async titleAt(projectId: string, branch: string, commit: string) {
    const [readme, manifest] = await Promise.all(
      ["README.md", "package.json"].map((path) =>
        this.executor.file(projectId, branch, path, commit),
      ),
    );
    const title = /^# (.+)$/m.exec(readme!.content ?? "")?.[1]?.trim() ?? "";
    const { name } = JSON.parse(manifest!.content ?? "{}") as { name: string };
    return projectName(title) === name ? title : name;
  }

  /**
   * The applications the tool writes on a branch, with their ports: those it wrote there before, and
   * those that have the admin API it gives each one. A folder a developer made is theirs.
   */
  private async appsOf(projectId: string, branch: string, known: readonly string[]) {
    const folders = (await this.entriesOf(projectId, branch, "apps")).filter(
      (entry) => entry.type === "folder",
    );
    const apps = await Promise.all(
      folders.map(async ({ name, path }) => {
        if (!known.includes(name)) {
          const admin = await this.entriesOf(projectId, branch, `${path}/src/admin`);
          if (!admin.some((entry) => entry.name === "admin.module.ts")) return [];
        }
        return [{ id: name, port: await this.portOf(projectId, branch, path) }];
      }),
    );
    return apps.flat();
  }

  private async portOf(projectId: string, branch: string, folder: string) {
    try {
      const { content } = await this.executor.file(projectId, branch, `${folder}/.env.example`);
      return Number(/^PORT=(\d+)\s*$/m.exec(content ?? "")?.[1] ?? DEFAULT_PORT);
    } catch (error) {
      if (isMissing(error)) return DEFAULT_PORT;
      throw error;
    }
  }

  /** What a folder of a branch holds: nothing for one that is not there. */
  private async entriesOf(projectId: string, branch: string, path: string) {
    try {
      return (await this.executor.tree(projectId, branch, path)).entries;
    } catch (error) {
      if (isMissing(error)) return [] satisfies RepositoryTree["entries"];
      throw error;
    }
  }
}
