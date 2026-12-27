import { Inject, Injectable } from "@nestjs/common";
import { accountsTable, type Db, type Tx, securityEventsTable } from "@repo/db";
import { SECURITY_LOG_PAGE, type SecurityEvent, type SecurityLogQuery } from "@repo/schemas";
import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { avatarUrlOf } from "#src/accounts/account-row";
import { DB } from "#src/database";

/** How long the log is kept: long enough to look back at a suspicion, not for ever. */
const KEEP_DAYS = 180;
/** How many events a page of the log reads. */
const PAGE = SECURITY_LOG_PAGE;
const PERIOD_HOURS = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30 } as const;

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

  async note(event: SecurityNote, db: Db | Tx = this.db) {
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

  /**
   * Events, of one account or of all, newest first unless the query says otherwise. The search, the
   * filters and the order apply to the whole log in the database: a page is only a window on it.
   * `total` counts what matches, whatever the page holds.
   */
  async read(accountId?: string, query: Partial<SecurityLogQuery> = {}, limit = PAGE) {
    const actor = alias(accountsTable, "actor");
    const conditions: (SQL | undefined)[] = [
      accountId === undefined ? undefined : eq(securityEventsTable.accountId, accountId),
      query.kind?.length ? inArray(securityEventsTable.kind, query.kind) : undefined,
      query.account?.length ? inArray(securityEventsTable.accountId, query.account) : undefined,
      query.actor?.length ? inArray(securityEventsTable.actorId, query.actor) : undefined,
      query.period
        ? gte(
            securityEventsTable.createdAt,
            sql`now() - make_interval(hours => ${PERIOD_HOURS[query.period]})`,
          )
        : undefined,
    ];
    if (query.q) {
      // `%` and `_` typed by the viewer mean themselves: they are escaped for LIKE.
      const like = `%${query.q.replace(/[\\%_]/g, "\\$&")}%`;
      conditions.push(
        or(
          ilike(securityEventsTable.email, like),
          ilike(accountsTable.name, like),
          ilike(actor.name, like),
          ilike(securityEventsTable.kind, like),
          ilike(securityEventsTable.detail, like),
          ilike(securityEventsTable.userAgent, like),
        ),
      );
    }
    const where = and(...conditions);
    const direction = query.direction === "asc" ? asc : desc;
    const column = {
      when: securityEventsTable.createdAt,
      person: sql`lower(coalesce(${accountsTable.name}, ${securityEventsTable.email}))`,
      event: securityEventsTable.kind,
      actor: sql`lower(${actor.name})`,
    }[query.sort ?? "when"];
    const [{ total } = { total: 0 }] = await this.db
      .select({ total: count() })
      .from(securityEventsTable)
      .leftJoin(actor, eq(actor.id, securityEventsTable.actorId))
      .leftJoin(accountsTable, eq(accountsTable.id, securityEventsTable.accountId))
      .where(where);
    const rows = await this.db
      .select({ event: securityEventsTable, actorName: actor.name, subject: accountsTable })
      .from(securityEventsTable)
      .leftJoin(actor, eq(actor.id, securityEventsTable.actorId))
      .leftJoin(accountsTable, eq(accountsTable.id, securityEventsTable.accountId))
      .where(where)
      // The id breaks ties, so that a page boundary never repeats or skips a line.
      .orderBy(direction(column), direction(securityEventsTable.id))
      .limit(limit)
      .offset(query.offset ?? 0);
    const events = rows.map(({ event, actorName, subject }): SecurityEvent => ({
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
    return { events, total };
  }
}
