import { Body, Controller, Inject, Req } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  type ConnectionResult,
  connectionResultSchema,
  connectionTestSchema,
  servesAdmin,
  type ConnectionTest,
} from "@repo/schemas";

import { ProjectAccess } from "#src/accounts/project-access";
import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { AdminClient, EnvironmentError } from "#src/projects/environments/admin-client";
import { ProjectsService } from "#src/projects/projects.service";
import { missing, refuse } from "#src/refusals";
import { Route } from "#src/routes/route";

/**
 * Tests an address before a form saves it: the admin API of an API, which says which application
 * it is, or the page of a web app. Never a 424: what failed is the state of the answer.
 */
@ApiTags("projects")
@Controller("connection-tests")
export class ConnectionTestsController {
  constructor(
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(ProjectAccess) private readonly access: ProjectAccess,
  ) {}

  /**
   * The key travels in the body, never in the address. Without one, the key the platform keeps
   * for this application in this environment is used, at its own address only,
   * for who reaches its project: the guard, which reads the address, does not see it in the body.
   */
  @Route.post(undefined, {
    returns: { schema: connectionResultSchema, id: "ConnectionResult", status: 200 },
    errors: {
      400: "A body that is invalid, or no key to send: none given, none kept for this address",
      404: "No such project, for the key it keeps",
    },
  })
  async testConnection(
    @Req() request: SignedInRequest,
    @Body({ schema: connectionTestSchema }) body: ConnectionTest,
  ): Promise<ConnectionResult> {
    if (body.stored && !(await this.access.reaches(request.account, body.stored.projectId))) {
      throw missing("project");
    }
    const started = performance.now();
    const ms = () => Math.round(performance.now() - started);
    try {
      if (!servesAdmin(body)) {
        const { status } = await this.admin.probe(body.url);
        return status < 400
          ? { state: "up", http: { status }, ms: ms() }
          : {
              state: "failed",
              message: `The page answered ${status}`,
              http: { status },
              ms: ms(),
            };
      }
      const key =
        body.key ?? (body.stored ? await this.projects.keptKey(body.stored, body.url) : undefined);
      if (key === undefined) {
        throw refuse.badRequest("give_admin_key", "Give the ADMIN_API_KEY of this API");
      }
      const meta = await this.admin.meta({ url: body.url, key }, { fresh: true });
      return { state: "up", self: meta.app?.id ?? null, revision: meta.revision, ms: ms() };
    } catch (error) {
      if (error instanceof EnvironmentError) {
        return { state: error.problem, message: error.message, ms: ms() };
      }
      throw error;
    }
  }
}
