import { Inject, Injectable } from "@nestjs/common";
import type { EnvironmentParams } from "@repo/environment-reader";
import { adminPersonAccessSchema, type ChangePersonAccess } from "@repo/schemas";

import type { SecurityNote } from "#src/accounts/security-log";
import { AdminClient } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { type Asker, PeopleLog } from "#src/projects/environments/people/people-log";

/**
 * The access of the people who sign in to the applications of an environment (ADR 0069), changed by
 * an admin of the tool: a write a protected environment takes (an exception to ADR 0024).
 */
@Injectable()
export class PeopleAccessService {
  constructor(
    @Inject(PeopleLog) private readonly log: PeopleLog,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(AdminClient) private readonly admin: AdminClient,
  ) {}

  /** Noted in the activity before it is sent (PeopleLog.noted). */
  async change(params: EnvironmentParams, change: ChangePersonAccess, asker: Asker) {
    const { name } = await this.log.placeOf(params);
    return this.log.noted(eventsOf(change, name), asker, (sent) =>
      this.health.write(params, async (target) => {
        await this.admin.require(target, "people");
        sent();
        return this.admin.send(target, "PATCH", "people", change, adminPersonAccessSchema);
      }),
    );
  }
}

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
