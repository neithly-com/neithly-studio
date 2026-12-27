import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  actOnPerson,
  type EnvironmentParams,
  readPersonExtensions,
} from "@repo/environment-reader";
import type { Account, ActOnPerson } from "@repo/schemas";

import { PeopleService } from "#src/accounts/people.service";
import { messageOf } from "#src/projects/background";
import { AdminClient, httpErrorOf } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { type Asker, PeopleLog } from "#src/projects/environments/people/people-log";
import { ProjectsService } from "#src/projects/projects.service";
import { refuse } from "#src/refusals";

/**
 * What the extensions of an environment know of a person of its applications, and their actions on
 * them (revision 31, ADR 0100), relayed to the console.
 */
@Injectable()
export class PersonExtensionsService {
  private readonly logger = new Logger(PersonExtensionsService.name);

  constructor(
    @Inject(PeopleLog) private readonly log: PeopleLog,
    @Inject(PeopleService) private readonly people: PeopleService,
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(AdminClient) private readonly admin: AdminClient,
  ) {}

  async read(params: EnvironmentParams, id: string, by: Account) {
    const place = await this.log.placeOf(params);
    // Whom to ask, for who could run an action elsewhere: a reader runs none anywhere.
    const asks = place.protected && by.role === "developer";
    const admins = asks ? await this.people.adminNames() : [];
    try {
      const read = await readPersonExtensions({
        id,
        apis: await this.projects.deployed(params),
        admin: this.admin.reader,
        call: (applicationId, ask) => this.health.application(params, applicationId, ask),
        failed: (name, error) =>
          this.logger.warn(`${name} did not say what its extensions know: ${messageOf(error)}`),
      });
      return { ...read, admins };
    } catch (error) {
      throw httpErrorOf(error);
    }
  }

  /**
   * An action may open the account of a person: in a protected environment, only an admin of the tool
   * runs one, signed in without an API key. It is asked here and not by the project, whose key says
   * nothing of who asks. Noted in the activity before it is sent (PeopleLog.noted), without what it
   * gives to copy.
   */
  async act(params: EnvironmentParams, asked: ActOnPerson, asker: Asker & { viaKey: boolean }) {
    const place = await this.log.placeOf(params);
    if (place.protected && asker.viaKey) {
      throw refuse.forbidden("api_key_cannot_do_this", "An API key cannot do this");
    }
    if (place.protected && asker.by.role !== "admin") {
      throw refuse.forbidden("admin_only", "Only an admin may do this");
    }
    const detail = [asked.action, asked.extension, asked.id, place.name].join(" · ");
    return this.log.noted([{ kind: "app_person_action", detail }], asker, (sent) =>
      this.health.application(params, asked.applicationId, (target) =>
        actOnPerson(this.admin.reader, target, asked, sent),
      ),
    );
  }
}
