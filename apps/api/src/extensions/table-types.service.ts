import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { TABLE_TYPES_PATH } from "@repo/element-index";
import { LOCK_FILES, lockSource, readLock } from "@repo/extensions/apply";
import { messageText, saidOf } from "@repo/extensions/messages";
import { ExtensionStore } from "@repo/extensions/store";
import type { SetTableType, TableTypes } from "@repo/schemas";

import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import { DraftsService } from "#src/projects/branches/drafts.service";
import { ExecutorClient } from "#src/projects/repository/executor-client";

import { BranchChanges } from "./branch-changes";
import { retyped, tableFiles, typesOf } from "./table-matches";
import { branchLocales, withLabels } from "./type-labels";

/** Refused with its reasons, and their codes for the console to say them. */
const refused = (problem: string, message: string, problems: string[]) =>
  new ConflictException({
    statusCode: 409,
    problem,
    message,
    problems,
    said: saidOf([message, ...problems]),
  });

/** What the tables of a project are for (ADR 0100): read and changed in the drafts of a branch. */
@Injectable()
export class TableTypesService {
  constructor(
    @Inject(ExtensionStore) private readonly store: ExtensionStore,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
    @Inject(DraftsService) private readonly drafts: DraftsService,
    @Inject(BranchCommits) private readonly branchCommits: BranchCommits,
    @Inject(BranchChanges) private readonly changes: BranchChanges,
  ) {}

  async read(projectId: string, branch: string): Promise<TableTypes> {
    const { lock, files, reader } = await this.branch(projectId, branch);
    const shown = typesOf(lock, files, (key) => this.nameOf(key));
    const types = shown && withLabels(shown, await branchLocales(lock, reader));
    // Never as tables with no type: a column an extension uses would look free.
    if (!types) {
      const problem = messageText({ code: "typesUnread", path: TABLE_TYPES_PATH });
      throw refused("table_types_unread", "The types of the tables cannot be read", [problem]);
    }
    return { branch, types };
  }

  async set(projectId: string, body: SetTableType) {
    await this.branchCommits.refuseProtected(projectId, body.branch);
    const { lock, files, shown, reader } = await this.branch(projectId, body.branch);
    const { problems, changes } = retyped(lock, files, body, (key) => this.nameOf(key));
    if (problems.length > 0) {
      const message = "The type of the table cannot change so";
      throw refused("table_type_not_changed", message, problems.map(messageText));
    }
    const made = await this.changes.changed(projectId, body.branch, changes, reader);
    return {
      branch: body.branch,
      files: await this.changes.toDrafts(projectId, body.branch, shown, made),
    };
  }

  /** The branch as the editor shows it: its lock and the files that say its tables. */
  private async branch(projectId: string, branch: string) {
    const shown = await this.drafts.shown(projectId, branch);
    const reader = async (path: string) => (await shown.read(path))?.content;
    const locks = new Map<string, string | undefined>();
    for (const path of LOCK_FILES.slice(0, 2)) locks.set(path, await reader(path));
    const { paths } = await this.executor.fileList(projectId, branch);
    return {
      shown,
      reader,
      lock: readLock(lockSource((path) => locks.get(path))),
      files: await tableFiles(paths, reader),
    };
  }

  private nameOf(key: string) {
    return this.store.find(key)?.extension.name ?? key;
  }
}
