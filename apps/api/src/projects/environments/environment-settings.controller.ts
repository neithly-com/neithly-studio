import { Body, Controller, Inject, Param, Req, UseFilters } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  type EnvironmentParams,
  environmentParamsSchema,
  environmentSchema,
  type SaveEnvironment,
  saveEnvironmentSchema,
} from "@repo/schemas";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { OnAProject } from "#src/projects/on-a-project";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** What an environment deploys: its name, and the key and address of each application. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class EnvironmentSettingsController {
  constructor(
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
  ) {}

  /**
   * Its name, and what it deploys of each application: a key left out stays, at its address. The
   * four environments of a project come and go with it: none is added or deleted alone.
   */
  @Route.put(":projectId/environments/:environmentId", {
    returns: { schema: environmentSchema, id: "Environment" },
    errors: {
      403: "Only an admin takes the protection of an environment away, and changes the admin key or an address of Production; an API key never takes that protection away, nor changes the branch of a protected environment",
      409: "The project has an environment of that name, or its applications changed",
      503: "Dev: the executor does not answer, or has no bases for it (dev_unavailable); nothing is saved",
    },
  })
  @OnAProject("No such environment in this project", "projectId", "environmentId")
  async saveEnvironment(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Body({ schema: saveEnvironmentSchema }) body: SaveEnvironment,
    @Req() request: SignedInRequest,
  ) {
    try {
      // Closed unless the guard found an admin: no route is reached without an account (ADR 0088).
      const isAdmin = request.account?.role === "admin";
      return await this.projects.saveEnvironment(params.projectId, params.environmentId, body, {
        isAdmin,
        viaKey: request.viaKey === true,
      });
    } finally {
      // Another key, address or branch: the health read with the old ones is not shared again.
      // After a failure too, which may come once the save is committed.
      this.health.forgetHealth(params.environmentId);
    }
  }
}
