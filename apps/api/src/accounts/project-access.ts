import { Inject, Injectable } from "@nestjs/common";
import { accountsTable, type Db, projectMembersTable, projectsTable } from "@repo/db";
import type { Account } from "@repo/schemas";
import { and, eq, exists, or } from "drizzle-orm";

import { DB } from "#src/database";
import { isForeignKeyViolation } from "#src/postgres-errors";
import { refuse } from "#src/refusals";

/** The projects someone reaches: their ids, or `undefined` for all of them. */
export type Reach = ReadonlySet<string> | undefined;

/** Who asks: nobody while the tool has no account yet, when nothing is closed (ADR 0039). */
type Who = Pick<Account, "id" | "role"> | undefined;

/**
 * Which projects an account reaches (ADR 0062): an admin all of them, the others those they are
 * assigned to. Read again at each request, so that a change applies at the next one.
 *
 * The role asked is the one of the account in the database, not the one of the request: a key that
 * only reads makes its admin a reader for the request (ADR 0053), and still reaches every project.
 */
@Injectable()
export class ProjectAccess {
  constructor(@Inject(DB) private readonly db: Db) {}

  async reaches(who: Who, projectId: string) {
    if (who === undefined || who.role === "admin") return true;
    const [row] = await this.db
      .select({ id: accountsTable.id })
      .from(accountsTable)
      .where(
        and(
          eq(accountsTable.id, who.id),
          or(
            eq(accountsTable.role, "admin"),
            exists(
              this.db
                .select({ id: projectMembersTable.projectId })
                .from(projectMembersTable)
                .where(
                  and(
                    eq(projectMembersTable.projectId, projectId),
                    eq(projectMembersTable.accountId, accountsTable.id),
                  ),
                ),
            ),
          ),
        ),
      );
    return row !== undefined;
  }

  async reachOf(who: Who): Promise<Reach> {
    if (who === undefined || who.role === "admin") return undefined;
    const rows = await this.db
      .select({ role: accountsTable.role, projectId: projectMembersTable.projectId })
      .from(accountsTable)
      .leftJoin(projectMembersTable, eq(projectMembersTable.accountId, accountsTable.id))
      .where(eq(accountsTable.id, who.id));
    if (rows[0]?.role === "admin") return undefined;
    return new Set(rows.flatMap(({ projectId }) => projectId ?? []));
  }
}

/** Assigns an account to these projects and to no other, in the transaction of `tx`. */
export async function assignProjects(tx: Db, accountId: string, projectIds: readonly string[]) {
  await tx.delete(projectMembersTable).where(eq(projectMembersTable.accountId, accountId));
  await addProjects(tx, accountId, projectIds);
}

/** Assigns an account to these projects, besides those it has. */
export async function addProjects(tx: Db, accountId: string, projectIds: readonly string[]) {
  if (projectIds.length === 0) return;
  await orNoSuchProject(() =>
    tx
      .insert(projectMembersTable)
      .values([...new Set(projectIds)].map((projectId) => ({ projectId, accountId })))
      .onConflictDoNothing(),
  );
}

/** Assigns an account to every project there is now. */
export async function addEveryProject(tx: Db, accountId: string) {
  const projects = await tx.select({ id: projectsTable.id }).from(projectsTable).for("key share");
  await addProjects(
    tx,
    accountId,
    projects.map(({ id }) => id),
  );
}

/** Says a project that is gone as every route does. */
export async function orNoSuchProject<T>(write: () => Promise<T>) {
  try {
    return await write();
  } catch (error) {
    if (isForeignKeyViolation(error)) throw refuse.notFound("no_such_project", "No such project");
    throw error;
  }
}
