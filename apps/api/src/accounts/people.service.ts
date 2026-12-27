import { randomUUIDv7 } from "node:crypto";

import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  accountsTable,
  type Db,
  type Tx,
  invitationProjectsTable,
  invitationsTable,
  projectMembersTable,
  projectsTable,
  sessionsTable,
} from "@repo/db";
import type {
  Account,
  acceptInvitationSchema,
  Invitation,
  newInvitationSchema,
  newRoleSchema,
  Person,
  Role,
} from "@repo/schemas";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import type { z } from "zod";

import { accountOf, avatarUrlOf } from "#src/accounts/account-row";
import { AccountsService } from "#src/accounts/accounts.service";
import { invitationEnd, invitationHashOf, takeInvitation } from "#src/accounts/invitations";
import { checkPassword } from "#src/accounts/password-rules";
import { hashPassword } from "#src/accounts/passwords";
import {
  addEveryProject,
  addProjects,
  assignProjects,
  orNoSuchProject,
} from "#src/accounts/project-access";
import { SecurityLog } from "#src/accounts/security-log";
import { newToken } from "#src/accounts/token-hash";
import { DB } from "#src/database";
import { isUniqueViolation } from "#src/postgres-errors";
import { invitationBinding, KeyVault } from "#src/projects/repository/key-vault";
import { found, missing, refuse } from "#src/refusals";

/** How many project names a link tells: past them, the page says how many more there are. */
const INVITATION_PROJECT_NAMES = 3;

function personOf(row: typeof accountsTable.$inferSelect, projectIds: string[]): Person {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role as Role,
    avatarUrl: avatarUrlOf(row),
    createdAt: row.createdAt.toISOString(),
    disabled: row.disabledAt !== null,
    projectIds,
  };
}

/** The projects an account is assigned to. */
const projectIdsOf = (tx: Tx, accountId: string) =>
  tx
    .select({ id: projectMembersTable.projectId })
    .from(projectMembersTable)
    .where(eq(projectMembersTable.accountId, accountId))
    .orderBy(asc(projectMembersTable.projectId))
    .then((rows) => rows.map(({ id }) => id));

/** The unique index of the addresses, which drizzle-kit names. */
const EMAIL_INDEX = "accounts_email_index";

/**
 * The people of the tool, their roles and the invitations that bring more (ADR 0039). The admins
 * do all of it; the link of an invitation is the only way in besides the first account.
 */
@Injectable()
export class PeopleService {
  private readonly logger = new Logger(PeopleService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(AccountsService) private readonly accounts: AccountsService,
    @Inject(SecurityLog) private readonly log: SecurityLog,
    @Inject(KeyVault) private readonly vault: KeyVault,
  ) {}

  async list() {
    const [rows, members] = await Promise.all([
      this.db.select().from(accountsTable).orderBy(asc(accountsTable.createdAt)),
      this.db.select().from(projectMembersTable).orderBy(asc(projectMembersTable.projectId)),
    ]);
    const membersOf = Map.groupBy(members, (member) => member.accountId);
    return rows.map((row) =>
      personOf(
        row,
        (membersOf.get(row.id) ?? []).map(({ projectId }) => projectId),
      ),
    );
  }

  /** The names of the admins who can sign in, the oldest first: whom to ask what only they do. */
  async adminNames() {
    const rows = await this.db
      .select({ name: accountsTable.name })
      .from(accountsTable)
      .where(and(eq(accountsTable.role, "admin"), isNull(accountsTable.disabledAt)))
      .orderBy(asc(accountsTable.createdAt));
    return rows.map(({ name }) => name);
  }

  /**
   * Changes a role or removes a person, under a lock: the tool must keep one admin who can sign
   * in, whatever two admins demote or remove at once. `lastAdmin` says `row` is that one.
   */
  private async changing<T>(
    accountId: string,
    change: (tx: Tx, row: typeof accountsTable.$inferSelect, lastAdmin: boolean) => Promise<T>,
  ) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`lock table ${accountsTable} in exclusive mode`);
      const row = found(
        await tx.select().from(accountsTable).where(eq(accountsTable.id, accountId)),
        "person",
      );
      const [count] = await tx
        .select({ admins: sql<number>`count(*)::int` })
        .from(accountsTable)
        .where(and(eq(accountsTable.role, "admin"), isNull(accountsTable.disabledAt)));
      // A disabled admin signs in nowhere: removing or demoting them takes nothing away.
      const lastAdmin = row.role === "admin" && !row.disabledAt && (count?.admins ?? 0) <= 1;
      return change(tx, row, lastAdmin);
    });
  }

  /**
   * Their role, and with `projectIds` the projects that replace theirs (ADR 0066), in one move:
   * nobody is left with the new role on the old projects.
   */
  async setRole(
    accountId: string,
    { role, projectIds }: z.output<typeof newRoleSchema>,
    by?: Account,
  ) {
    return this.changing(accountId, async (tx, row, lastAdmin) => {
      if (lastAdmin && role !== "admin") {
        throw refuse.conflict("last_admin", "The tool needs one admin at least");
      }
      const [updated] = await tx
        .update(accountsTable)
        .set({ role })
        .where(eq(accountsTable.id, accountId))
        .returning();
      const before = await projectIdsOf(tx, accountId);
      if (projectIds) await assignProjects(tx, accountId, projectIds);
      const after = await projectIdsOf(tx, accountId);
      if (row.role !== role) {
        await this.log.note(
          { accountId, email: row.email, kind: "role_changed", detail: role, actorId: by?.id },
          tx,
        );
      }
      // Both lists are sorted by id.
      if (before.join() !== after.join()) {
        await this.log.note(
          { accountId, email: row.email, kind: "projects_changed", actorId: by?.id },
          tx,
        );
      }
      return personOf(updated!, after);
    });
  }

  /**
   * Their sessions go with them (the foreign key), so they are signed out at once. `by` is who
   * did it: themselves, or an admin. The log keeps the address, as the account is gone.
   */
  async remove(accountId: string, by?: string) {
    await this.changing(accountId, async (tx, row, lastAdmin) => {
      if (lastAdmin) {
        throw refuse.conflict("last_admin", "The tool needs one admin at least");
      }
      await this.log.note(
        { accountId, email: row.email, kind: "account_deleted", actorId: by },
        tx,
      );
      await tx.delete(accountsTable).where(eq(accountsTable.id, accountId));
    });
  }

  /**
   * Turns an account off or on. Off, it is signed out at once and signs in nowhere (password,
   * passkey, GitHub, API key). The last admin cannot be turned off: nobody could turn it on.
   */
  async setDisabled(accountId: string, disabled: boolean, by: Account) {
    return this.changing(accountId, async (tx, row, lastAdmin) => {
      if (disabled && row.id === by.id) {
        throw refuse.conflict("cannot_disable_yourself", "You cannot disable your own account");
      }
      if (disabled && lastAdmin) {
        throw refuse.conflict("last_admin", "The tool needs one admin at least");
      }
      const [updated] = await tx
        .update(accountsTable)
        .set({ disabledAt: disabled ? sql`now()` : null })
        .where(eq(accountsTable.id, accountId))
        .returning();
      if (disabled) {
        await tx.delete(sessionsTable).where(eq(sessionsTable.accountId, accountId));
      }
      await this.log.note(
        {
          accountId,
          email: row.email,
          kind: disabled ? "account_disabled" : "account_enabled",
          actorId: by.id,
        },
        tx,
      );
      return personOf(updated!, await projectIdsOf(tx, accountId));
    });
  }

  /**
   * Hands the admin role to someone, and steps down to developer, in one move: the tool keeps
   * its one admin at all times. It does not touch the other admins. The one who steps down keeps
   * every project there is, so as not to lose sight of their own work (ADR 0066).
   */
  async handOver(accountId: string, by: Account) {
    if (accountId === by.id) {
      throw refuse.conflict("cannot_hand_over_to_yourself", "Choose someone else");
    }
    return this.changing(accountId, async (tx, row) => {
      if (row.disabledAt) {
        throw refuse.conflict("account_is_disabled", "Enable this account before handing over");
      }
      await tx.update(accountsTable).set({ role: "admin" }).where(eq(accountsTable.id, accountId));
      await tx.update(accountsTable).set({ role: "developer" }).where(eq(accountsTable.id, by.id));
      await addEveryProject(tx, by.id);
      await this.log.note(
        { accountId, email: row.email, kind: "admin_handed_over", actorId: by.id },
        tx,
      );
      const [updated] = await tx
        .select()
        .from(accountsTable)
        .where(eq(accountsTable.id, accountId));
      return personOf(updated!, await projectIdsOf(tx, accountId));
    });
  }

  /** Makes a link for a role and projects. An admin reaches them all: theirs are left out. */
  async invite(by: Account, { role, projectIds }: z.output<typeof newInvitationSchema>) {
    const id = randomUUIDv7();
    const token = newToken();
    const projects = role === "admin" ? [] : [...new Set(projectIds)];
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(invitationsTable)
        .values({
          id,
          tokenHash: invitationHashOf(token),
          token: this.seal(token, id),
          role,
          createdBy: by.id,
          expiresAt: invitationEnd(),
        })
        .returning();
      if (projects.length > 0) {
        await orNoSuchProject(() =>
          tx
            .insert(invitationProjectsTable)
            .values(projects.map((projectId) => ({ invitationId: id, projectId }))),
        );
      }
      // Said on the admin who made it: the person has no account yet, and a link of the admin
      // role opens the tool with no password (D4).
      await this.log.note(
        { accountId: by.id, email: by.email, kind: "invitation_created", detail: role },
        tx,
      );
      return { ...this.invitationOf(row!, by.name, projects), token };
    });
  }

  /** The links that wait, each with what it gives and its token, for an admin to give it again. */
  async pending() {
    const [rows, projects] = await Promise.all([
      this.db
        .select({ invitation: invitationsTable, by: accountsTable.name })
        .from(invitationsTable)
        .innerJoin(accountsTable, eq(accountsTable.id, invitationsTable.createdBy))
        .where(gt(invitationsTable.expiresAt, sql`now()`))
        .orderBy(asc(invitationsTable.createdAt)),
      this.db
        .select()
        .from(invitationProjectsTable)
        .orderBy(asc(invitationProjectsTable.projectId)),
    ]);
    const projectsOf = Map.groupBy(projects, (project) => project.invitationId);
    return rows.map(({ invitation, by }) =>
      this.invitationOf(
        invitation,
        by,
        (projectsOf.get(invitation.id) ?? []).map(({ projectId }) => projectId),
      ),
    );
  }

  private invitationOf(
    row: typeof invitationsTable.$inferSelect,
    createdBy: string,
    projectIds: string[],
  ): Invitation {
    return {
      id: row.id,
      role: row.role as Role,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      createdBy,
      projectIds,
      token: this.open(row),
    };
  }

  /** Null without the secret (a development without bootstrap): the link is then shown once. */
  private seal(token: string, invitationId: string) {
    return this.vault.canSeal ? this.vault.seal(token, invitationBinding(invitationId)) : null;
  }

  /** Null for a link of before ADR 0066, or sealed with a secret that changed: it still works. */
  private open({ id, token }: typeof invitationsTable.$inferSelect) {
    if (token === null) return null;
    try {
      return this.vault.open(token, invitationBinding(id));
    } catch (error) {
      this.logger.warn(
        `The link of the invitation ${id} does not open: ${(error as Error).message}`,
      );
      return null;
    }
  }

  async revoke(invitationId: string, by: Account) {
    // The line is written with the delete, as the creation writes its own: no revoked link
    // without its trace.
    await this.db.transaction(async (tx) => {
      const gone = await tx
        .delete(invitationsTable)
        .where(eq(invitationsTable.id, invitationId))
        .returning({ id: invitationsTable.id, role: invitationsTable.role });
      if (gone.length === 0) throw missing("invitation");
      await this.log.note(
        {
          accountId: by.id,
          email: by.email,
          kind: "invitation_revoked",
          detail: gone[0]!.role,
        },
        tx,
      );
    });
  }

  /**
   * What a link gives, for its page: the role, who made it and the projects it opens, as the
   * names of the first few and how many there are. One answer for a token that is unknown, used
   * or ended. Whoever holds the link reads the names of the person who invited them and of the
   * projects they are invited to, nothing else of either.
   */
  async previewOf(token: string) {
    const row = found(
      await this.db
        .select({
          id: invitationsTable.id,
          role: invitationsTable.role,
          by: accountsTable.name,
        })
        .from(invitationsTable)
        .innerJoin(accountsTable, eq(accountsTable.id, invitationsTable.createdBy))
        .where(
          and(
            eq(invitationsTable.tokenHash, invitationHashOf(token)),
            gt(invitationsTable.expiresAt, sql`now()`),
          ),
        ),
      "invitationInvalid",
    );
    const projects = await this.db
      .select({ name: projectsTable.name })
      .from(invitationProjectsTable)
      .innerJoin(projectsTable, eq(projectsTable.id, invitationProjectsTable.projectId))
      .where(eq(invitationProjectsTable.invitationId, row.id))
      .orderBy(asc(projectsTable.name));
    return {
      role: row.role as Role,
      invitedBy: row.by,
      projectCount: projects.length,
      projectNames: projects.slice(0, INVITATION_PROJECT_NAMES).map((project) => project.name),
    };
  }

  /**
   * Makes the account of an invitation, signed in at once. The link is used up in the same
   * transaction: of two who open it together, one gets the account, the other 404.
   */
  async accept(body: z.output<typeof acceptInvitationSchema>, userAgent?: string | null) {
    checkPassword(body.password, body);
    const passwordHash = await hashPassword(body.password);
    try {
      const account = await this.db.transaction(async (tx) => {
        const used = await takeInvitation(tx, body.token);
        if (!used) throw missing("invitationInvalid");
        const [row] = await tx
          .insert(accountsTable)
          .values({ email: body.email, name: body.name, passwordHash, role: used.role })
          .returning();
        await addProjects(tx, row!.id, used.projectIds);
        await this.log.note(
          {
            accountId: row!.id,
            email: row!.email,
            kind: "account_created",
            detail: used.role,
            actorId: used.createdBy,
          },
          tx,
        );
        return row!;
      });
      return {
        account: accountOf(account),
        token: await this.accounts.openSession(account.id, userAgent),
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
