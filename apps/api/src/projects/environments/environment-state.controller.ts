import { Controller, Inject, Param, UseFilters } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  type EnvironmentParams,
  environmentHealthSchema,
  environmentParamsSchema,
  environmentPlanSchema,
  environmentVariablesSchema,
} from "@repo/schemas";

import { EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { EnvironmentVariablesService } from "#src/projects/environments/environment-variables.service";
import { readByBrowser } from "#src/projects/environments/on-an-environment";
import { OnAProject } from "#src/projects/on-a-project";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** What an environment says of the APIs it deploys: how they answer, what they run, what they lack. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class EnvironmentStateController {
  constructor(
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(EnvironmentVariablesService)
    private readonly variables: EnvironmentVariablesService,
  ) {}

  /**
   * How each application of the environment answers, and its runs split between them: read by
   * one API, the next one when it fails. Never a 424: what failed is the state of each.
   */
  @Route.get(":projectId/environments/:environmentId/health", {
    returns: { schema: environmentHealthSchema, id: "EnvironmentHealth" },
  })
  @OnAProject("No such environment in this project", "projectId", "environmentId")
  @readByBrowser
  readEnvironmentHealth(@Param({ schema: environmentParamsSchema }) params: EnvironmentParams) {
    return this.health.health(params);
  }

  /** What each API of the environment says it runs: read now, or kept from its last answer. */
  @Route.get(":projectId/environments/:environmentId/plan", {
    returns: { schema: environmentPlanSchema, id: "EnvironmentPlan" },
  })
  @OnAProject("No such environment in this project", "projectId", "environmentId")
  @readByBrowser
  readEnvironmentPlan(@Param({ schema: environmentParamsSchema }) params: EnvironmentParams) {
    return this.health.plan(params);
  }

  /**
   * Which variables each API of the environment lacks of what its code expects: their names, never
   * a value (ADR 0043). Read against the `.env.example` of the branch the environment runs.
   */
  @Route.get(":projectId/environments/:environmentId/variables", {
    returns: { schema: environmentVariablesSchema, id: "EnvironmentVariables" },
  })
  @OnAProject("No such environment in this project", "projectId", "environmentId")
  @readByBrowser
  readEnvironmentVariables(@Param({ schema: environmentParamsSchema }) params: EnvironmentParams) {
    return this.variables.read(params);
  }
}
