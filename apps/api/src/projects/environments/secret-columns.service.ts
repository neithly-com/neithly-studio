import { Inject, Injectable } from "@nestjs/common";
import { type Db, environmentsTable } from "@repo/db";
import type { EnvironmentParams } from "@repo/environment-reader";
import { LOCK_FILES } from "@repo/extensions/apply";
import { secretColumnsOf, secretTablesOf } from "@repo/extensions/secret-columns";
import { and, eq } from "drizzle-orm";

import { DB } from "#src/database";
import { DEV_BRANCH } from "#src/projects/dev/dev.service";
import { ExecutorClient, ExecutorError } from "#src/projects/repository/executor-client";
import { refuse } from "#src/refusals";

/**
 * The columns the tool gives to nobody, whatever their role: the password hash of a module, which
 * its manifest names (`secretColumns`) and the lock records, or which the tool knows of a module
 * added before its manifest said so. They are read from the code of the branch the environment
 * runs, so that a project made before this rule is protected without adding the module again.
 * A reader is also kept from the columns the code marks `privateColumn` (the controller).
 */
@Injectable()
export class SecretColumnsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ExecutorClient) private readonly executor: ExecutorClient,
  ) {}

  /** The secret columns of every table of the environment, by table name. */
  async of(params: EnvironmentParams): Promise<Map<string, Set<string>>> {
    const result = new Map<string, Set<string>>();
    // A tool with no executor has no repository, so no module, so no secret column to read for.
    if (!this.executor.configured) return result;
    const [environment] = await this.db
      .select({
        branch: environmentsTable.branch,
        deployedByTool: environmentsTable.deployedByTool,
      })
      .from(environmentsTable)
      .where(
        and(
          eq(environmentsTable.id, params.environmentId),
          eq(environmentsTable.projectId, params.projectId),
        ),
      );
    const branch = environment?.branch ?? (environment?.deployedByTool ? DEV_BRANCH : null);
    if (branch === null) return result;
    let lockText: string | null = null;
    for (const path of LOCK_FILES.slice(0, 2)) {
      lockText = await this.text(params.projectId, branch, path);
      if (lockText !== null) break;
    }
    if (lockText === null) return result;
    // Whatever the tool cannot read of what protects a column, it does not guess: the rows are
    // refused (503) until the lock, the table file and the columns it names agree again.
    const unreadable = () =>
      refuse.unavailable(
        "secret_columns_unreadable",
        "The columns this project keeps secret cannot be read: the rows are not given until they can",
      );
    let tables;
    try {
      tables = secretTablesOf(lockText);
    } catch {
      throw unreadable();
    }
    for (const { path, keys } of tables) {
      const content = await this.text(params.projectId, branch, path);
      const secret = content === null ? undefined : secretColumnsOf(content, keys);
      if (secret === undefined || secret.columns.length < new Set(keys).size) throw unreadable();
      result.set(secret.table, new Set(secret.columns));
    }
    return result;
  }

  private async text(projectId: string, branch: string, path: string) {
    try {
      return (await this.executor.file(projectId, branch, path)).content ?? "";
    } catch (error) {
      if (error instanceof ExecutorError && error.statusCode === 404) return null;
      throw error;
    }
  }
}
