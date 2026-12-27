import { Inject, Injectable } from "@nestjs/common";
import { type Db, environmentsTable, projectsTable } from "@repo/db";
import { type EnvironmentParams, maybeMade } from "@repo/environment-reader";
import type { Account } from "@repo/schemas";
import { and, eq } from "drizzle-orm";

import { SecurityLog, type SecurityNote } from "#src/accounts/security-log";
import { DB } from "#src/database";
import { found } from "#src/refusals";

/** Who asked, as the log keeps it. */
export type Asker = { by: Account; userAgent: string | undefined };

/** What the activity of the tool keeps of what is done to the people of an application. */
@Injectable()
export class PeopleLog {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(SecurityLog) private readonly log: SecurityLog,
  ) {}

  /** Where it is done: « Boutique / Production », as the log says it, and whether it is protected. */
  async placeOf({ projectId, environmentId }: EnvironmentParams) {
    const place = found(
      await this.db
        .select({
          project: projectsTable.name,
          environment: environmentsTable.name,
          protected: environmentsTable.protected,
        })
        .from(environmentsTable)
        .innerJoin(projectsTable, eq(projectsTable.id, environmentsTable.projectId))
        .where(and(eq(environmentsTable.id, environmentId), eq(projectsTable.id, projectId))),
      "environment",
    );
    return { name: `${place.project} / ${place.environment}`, protected: place.protected };
  }

  /**
   * Runs `act` with its lines written before, and kept there first: whatever stops this server,
   * nothing is done without its line. They are taken back when the application refused, and stay when
   * its answer got lost after `sent`, as it may have been done.
   */
  async noted<T>(
    events: readonly Pick<SecurityNote, "kind" | "detail">[],
    { by, userAgent }: Asker,
    act: (sent: () => void) => Promise<T>,
  ): Promise<T> {
    const lines = await this.db.transaction(async (tx) => {
      const ids: string[] = [];
      for (const event of events) {
        const line = { ...event, accountId: by.id, email: by.email, userAgent };
        ids.push(await this.log.note(line, tx));
      }
      return ids;
    });
    let sent = false;
    try {
      return await act(() => {
        sent = true;
      });
    } catch (error) {
      if (!(sent && maybeMade(error))) await this.log.takeBack(lines);
      throw error;
    }
  }
}
