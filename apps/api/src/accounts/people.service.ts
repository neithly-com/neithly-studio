import { Inject, Injectable } from "@nestjs/common";
import { accountsTable, type Db, invitationsTable } from "@repo/db";
import type { Account, acceptInvitationSchema, Invitation, Person, Role } from "@repo/schemas";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import type { z } from "zod";

import { AccountsService } from "#src/accounts/accounts.service";
import { invitationEnd, invitationHashOf, newInvitationToken } from "#src/accounts/invitations";
import { hashPassword } from "#src/accounts/passwords";
import { DB } from "#src/database";
import { isUniqueViolation } from "#src/postgres-errors";
import { refuse } from "#src/refusals";

function personOf(row: typeof accountsTable.$inferSelect): Person {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role as Role,
    createdAt: row.createdAt.toISOString(),
  };
}

function invitationOf(row: typeof invitationsTable.$inferSelect): Invitation {
  return {
    id: row.id,
    role: row.role as Role,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

/** The unique index of the addresses, which drizzle-kit names. */
const EMAIL_INDEX = "accounts_email_index";

/**
 * The people of the tool, their roles and the invitations that bring more (ADR 0039). The admins
 * do all of it; the link of an invitation is the only way in besides the first account.
 */
@Injectable()
export class PeopleService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AccountsService) private readonly accounts: AccountsService,
  ) {}

  async list() {
    const rows = await this.db.select().from(accountsTable).orderBy(asc(accountsTable.createdAt));
    return rows.map(personOf);
  }

  /**
   * Changes a role or removes a person, under a lock: the tool must keep one admin, whatever two
   * admins demote or remove at once.
   */
  private async changing<T>(
    accountId: string,
    change: (tx: Db, row: typeof accountsTable.$inferSelect, admins: number) => Promise<T>,
  ) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`lock table ${accountsTable} in exclusive mode`);
      const [row] = await tx.select().from(accountsTable).where(eq(accountsTable.id, accountId));
      if (!row) throw refuse.notFound("no_such_person", "No such person");
      const [count] = await tx
        .select({ admins: sql<number>`count(*)::int` })
        .from(accountsTable)
        .where(eq(accountsTable.role, "admin"));
      return change(tx as unknown as Db, row, count?.admins ?? 0);
    });
  }

  async setRole(accountId: string, role: Role) {
    return this.changing(accountId, async (tx, row, admins) => {
      if (row.role === "admin" && role !== "admin" && admins <= 1) {
        throw refuse.conflict("last_admin", "The tool needs one admin at least");
      }
      const [updated] = await tx
        .update(accountsTable)
        .set({ role })
        .where(eq(accountsTable.id, accountId))
        .returning();
      return personOf(updated!);
    });
  }

  /** Their sessions go with them (the foreign key), so they are signed out at once. */
  async remove(accountId: string) {
    await this.changing(accountId, async (tx, row, admins) => {
      if (row.role === "admin" && admins <= 1) {
        throw refuse.conflict("last_admin", "The tool needs one admin at least");
      }
      await tx.delete(accountsTable).where(eq(accountsTable.id, accountId));
    });
  }

  async invite(by: Account, role: Role) {
    const token = newInvitationToken();
    const [row] = await this.db
      .insert(invitationsTable)
      .values({
        tokenHash: invitationHashOf(token),
        role,
        createdBy: by.id,
        expiresAt: invitationEnd(),
      })
      .returning();
    return { ...invitationOf(row!), token };
  }

  async pending() {
    const rows = await this.db
      .select()
      .from(invitationsTable)
      .where(gt(invitationsTable.expiresAt, sql`now()`))
      .orderBy(asc(invitationsTable.createdAt));
    return rows.map(invitationOf);
  }

  async revoke(invitationId: string) {
    const gone = await this.db
      .delete(invitationsTable)
      .where(eq(invitationsTable.id, invitationId))
      .returning({ id: invitationsTable.id });
    if (gone.length === 0) throw refuse.notFound("no_such_invitation", "No such invitation");
  }

  /** The role a link gives, for its page: one answer for a token that is unknown, used or ended. */
  async roleOf(token: string) {
    const [row] = await this.db
      .select({ role: invitationsTable.role })
      .from(invitationsTable)
      .where(
        and(
          eq(invitationsTable.tokenHash, invitationHashOf(token)),
          gt(invitationsTable.expiresAt, sql`now()`),
        ),
      );
    if (!row) throw refuse.notFound("invitation_invalid", "This invitation is no longer valid");
    return { role: row.role as Role };
  }

  /**
   * Makes the account of an invitation, signed in at once. The link is used up in the same
   * transaction: of two who open it together, one gets the account, the other 404.
   */
  async accept(body: z.output<typeof acceptInvitationSchema>) {
    const passwordHash = await hashPassword(body.password);
    try {
      const account = await this.db.transaction(async (tx) => {
        const [used] = await tx
          .delete(invitationsTable)
          .where(
            and(
              eq(invitationsTable.tokenHash, invitationHashOf(body.token)),
              gt(invitationsTable.expiresAt, sql`now()`),
            ),
          )
          .returning();
        if (!used)
          throw refuse.notFound("invitation_invalid", "This invitation is no longer valid");
        const [row] = await tx
          .insert(accountsTable)
          .values({ email: body.email, name: body.name, passwordHash, role: used.role })
          .returning();
        return row!;
      });
      return {
        account: {
          id: account.id,
          email: account.email,
          name: account.name,
          role: account.role as Role,
        },
        token: await this.accounts.openSession(account.id),
      };
    } catch (error) {
      if (isUniqueViolation(error, EMAIL_INDEX)) {
        // The transaction rolled back: the invitation is still good for another address.
        throw refuse.conflict("email_taken", "An account has this email address already");
      }
      throw error;
    }
  }
}
