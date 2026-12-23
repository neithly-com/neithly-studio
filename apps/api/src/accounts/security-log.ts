import { Inject, Injectable } from "@nestjs/common";
import { accountsTable, type Db, securityEventsTable } from "@repo/db";
import type { SecurityEvent } from "@repo/schemas";
import { desc, eq, inArray, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { avatarUrlOf } from "#src/accounts/account-row";
import { DB } from "#src/database";

/** How long the log is kept: long enough to look back at a suspicion, not for ever. */
const KEEP_DAYS = 180;
/** How many events a page of the log reads. */
const PAGE = 100;

/** What happened, to whom, by whom, and from which browser. */
export type SecurityNote = {
  accountId: string | null;
  email: string;
  kind: SecurityEvent["kind"];
  /** An admin, when it is not the account itself. */
  actorId?: string;
  detail?: string;
  userAgent?: string | null;
};

/**
 * The log of sign-ins and sensitive changes (ADR 0061). It is written, never edited, and read by
 * the person it is about and by the admins. It holds no secret: an address, a role, a browser.
 */
@Injectable()
export class SecurityLog {
  constructor(@Inject(DB) private readonly db: Db) {}

  async note(event: SecurityNote, db: Db = this.db) {
    const [line] = await db
      .insert(securityEventsTable)
      .values({
        accountId: event.accountId,
        email: event.email,
        kind: event.kind,
        actorId: event.actorId,
        detail: event.detail,
        userAgent: event.userAgent?.slice(0, 300),
      })
      .returning({ id: securityEventsTable.id });
    // Each sign-in is a good moment to forget the events that are too old.
    if (event.kind === "sign_in") {
      await db
        .delete(securityEventsTable)
        .where(lt(securityEventsTable.createdAt, sql`now() - make_interval(days => ${KEEP_DAYS})`));
    }
    return line!.id;
  }

  /** Takes back the lines of a change written before it was sent, and refused: it was not made. */
  async takeBack(ids: readonly string[]) {
    await this.db.delete(securityEventsTable).where(inArray(securityEventsTable.id, [...ids]));
  }

  /** The newest events, of one account or of all. */
  async read(accountId?: string) {
    const actor = alias(accountsTable, "actor");
    const rows = await this.db
      .select({ event: securityEventsTable, actorName: actor.name, subject: accountsTable })
      .from(securityEventsTable)
      .leftJoin(actor, eq(actor.id, securityEventsTable.actorId))
      .leftJoin(accountsTable, eq(accountsTable.id, securityEventsTable.accountId))
      .where(accountId === undefined ? undefined : eq(securityEventsTable.accountId, accountId))
      .orderBy(desc(securityEventsTable.createdAt), desc(securityEventsTable.id))
      .limit(PAGE);
    return rows.map(({ event, actorName, subject }): SecurityEvent => ({
      id: event.id,
      kind: event.kind as SecurityEvent["kind"],
      email: event.email,
      accountName: subject?.name ?? null,
      avatarUrl: subject ? avatarUrlOf(subject) : null,
      actorName,
      detail: event.detail,
      userAgent: event.userAgent,
      createdAt: event.createdAt.toISOString(),
    }));
  }
}
