import { Inject, Injectable } from "@nestjs/common";
import { type Db, environmentsTable, projectsTable } from "@repo/db";
import { type EnvironmentParams, EnvironmentError } from "@repo/environment-reader";
import {
  type Account,
  type AdminPersonAccess,
  adminPersonAccessSchema,
  type ChangePersonAccess,
} from "@repo/schemas";
import { and, eq } from "drizzle-orm";

import { SecurityLog, type SecurityNote } from "#src/accounts/security-log";
import { DB } from "#src/database";
import { AdminClient } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { refuse } from "#src/refusals";

/**
 * The access of the people who sign in to the applications of an environment (ADR 0069), changed by
 * an admin of the tool: the one write a protected environment takes (the exception to ADR 0024).
 */
@Injectable()
export class PeopleAccessService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(SecurityLog) private readonly log: SecurityLog,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(AdminClient) private readonly admin: AdminClient,
  ) {}

  /**
   * Written in the log before it is sent, in one transaction: a change is never made without its
   * line, and one the application refused leaves none. An answer that got lost keeps its line, as
   * the change may have been made.
   */
  async change(
    params: EnvironmentParams,
    change: ChangePersonAccess,
    by: Account,
    userAgent: string | undefined,
  ) {
    const where = await this.nameOf(params);
    const outcome = await this.db.transaction(async (tx): Promise<Outcome> => {
      for (const event of eventsOf(change, where)) {
        await this.log.note(
          { ...event, accountId: by.id, email: by.email, userAgent },
          tx as unknown as Db,
        );
      }
      let sent = false;
      try {
        const person = await this.health.write(params, async (target) => {
          await this.admin.require(target, "people");
          sent = true;
          return this.admin.send(target, "PATCH", "people", change, adminPersonAccessSchema);
        });
        return { person };
      } catch (error) {
        if (sent && error instanceof EnvironmentError && MAYBE_MADE.has(error.problem)) {
          return { lost: error };
        }
        throw error;
      }
    });
    if ("lost" in outcome) throw outcome.lost;
    return outcome.person;
  }

  /** « Boutique / Production », as the log says where it was. */
  private async nameOf({ projectId, environmentId }: EnvironmentParams) {
    const [place] = await this.db
      .select({ project: projectsTable.name, environment: environmentsTable.name })
      .from(environmentsTable)
      .innerJoin(projectsTable, eq(projectsTable.id, environmentsTable.projectId))
      .where(and(eq(environmentsTable.id, environmentId), eq(projectsTable.id, projectId)));
    if (!place) {
      throw refuse.notFound("no_such_environment", "No such environment in this project");
    }
    return `${place.project} / ${place.environment}`;
  }
}

type Outcome = { person: AdminPersonAccess } | { lost: EnvironmentError };

/** No answer, or one that cannot be read: the application may have written before. */
const MAYBE_MADE: ReadonlySet<string> = new Set(["unreachable", "incompatible", "failed"]);

/** A line of the log for each thing changed. */
function eventsOf({ id, role, blocked }: ChangePersonAccess, where: string) {
  const person = `${id} · ${where}`;
  const events: Pick<SecurityNote, "kind" | "detail">[] = [];
  if (typeof role === "string") {
    events.push({ kind: "app_role_given", detail: `${role} · ${person}` });
  }
  if (role === null) events.push({ kind: "app_role_removed", detail: person });
  if (blocked !== undefined) {
    events.push({ kind: blocked ? "app_person_blocked" : "app_person_unblocked", detail: person });
  }
  return events;
}
