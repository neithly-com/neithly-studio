import { applyDecorators, Body, Controller, Inject, Param, Req, UseFilters } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  type DeployDev,
  deployDevSchema,
  devStateSchema,
  devVariablesSchema,
  type EnvironmentParams,
  environmentParamsSchema,
  jobSchema,
  repositoryErrorSchema,
} from "@repo/schemas";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { DevVariablesService } from "#src/projects/dev/dev-variables.service";
import { DevService } from "#src/projects/dev/dev.service";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

const error = repositoryErrorSchema;

const OnDev = () =>
  applyDecorators(
    ApiParam({ name: "projectId", required: true, schema: { type: "string", format: "uuid" } }),
    ApiParam({
      name: "environmentId",
      required: true,
      schema: { type: "string", format: "uuid" },
    }),
    ApiBadRequestResponse({ description: "An id that is no uuid", standardSchema: error }),
    ApiNotFoundResponse({
      description: "No such project or environment, or one the tool does not deploy",
      standardSchema: error,
    }),
    ApiServiceUnavailableResponse({
      description: "The executor does not answer, or has no bases for Dev",
      standardSchema: error,
    }),
  );

/**
 * Dev (ADR 0020): the environment the executor deploys at each commit on its branch. What it
 * runs and how, and a deploy asked by hand.
 */
@ApiTags("projects")
@UseFilters(ExecutorErrorFilter)
@Controller("projects/:projectId/environments/:environmentId/dev")
export class DevController {
  constructor(
    @Inject(DevService) private readonly dev: DevService,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(DevVariablesService) private readonly variables: DevVariablesService,
  ) {}

  /** The commit Dev runs, the head of its branch, its latest deploy, and each application. */
  @Route.get(undefined, { returns: { schema: devStateSchema, id: "DevState" } })
  @OnDev()
  readDev(@Param({ schema: environmentParamsSchema }) params: EnvironmentParams) {
    return this.dev.state(params.projectId, params.environmentId);
  }

  /** The variables of Dev: those its code expects and those it was given. Never a value. */
  @Route.get("variables", { returns: { schema: devVariablesSchema, id: "DevVariables" } })
  @OnDev()
  readDevVariables(@Param({ schema: environmentParamsSchema }) params: EnvironmentParams) {
    return this.variables.read(params.projectId, params.environmentId);
  }

  /** Deploys Dev again from the head of its branch: 202, and the job to follow. */
  @Route.post("deploy", { returns: { schema: jobSchema, status: 202 } })
  @OnDev()
  async deployDev(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Body({ schema: deployDevSchema }) { anyway }: DeployDev,
    @Req() request: SignedInRequest,
  ) {
    try {
      return await this.dev.deployNow(params.projectId, params.environmentId, {
        anyway,
        viaKey: request.viaKey === true,
      });
    } finally {
      // Its addresses and keys written again: the health read with the old ones is not shared.
      this.health.forgetHealth(params.environmentId);
    }
  }
}
