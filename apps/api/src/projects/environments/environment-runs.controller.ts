import { applyDecorators, Controller, Inject, Param, Query, UseFilters } from "@nestjs/common";
import { ApiParam, ApiQuery, ApiTags } from "@nestjs/swagger";
import { asQuery, needsRevision3 } from "@repo/environment-reader";
import {
  adminCallProblemsSchema,
  adminCallsSchema,
  adminEngineSchema,
  adminMetaSchema,
  adminRunFacetsSchema,
  adminRunSchema,
  adminRunsSchema,
  adminStepSchema,
  adminWorkflowsSchema,
  type CallProblemsQuery,
  callProblemsQuerySchema,
  type EnvironmentParams,
  environmentParamsSchema,
  MAX_RUNS_PER_PAGE,
  RUN_SORTS,
  RUN_STATUSES,
  type RunConditions,
  runConditionsSchema,
  type RunParams,
  runParamsSchema,
  type RunsQuery,
  runsQuerySchema,
  type StepParams,
  stepParamsSchema,
} from "@repo/schemas";

import { AdminClient, EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { OnAnEnvironment } from "#src/projects/environments/on-an-environment";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** The conditions of a filter of runs, as OpenAPI says them. */
const RUN_CONDITIONS = [
  ApiQuery({
    name: "workflow",
    required: false,
    description: "One slug, or several with commas (revision 3)",
    schema: { type: "string" },
  }),
  ApiQuery({
    name: "status",
    required: false,
    description: `One status, or several with commas (revision 3): ${RUN_STATUSES.join(", ")}`,
    schema: { type: "string" },
  }),
  ApiQuery({ name: "version", required: false, schema: { type: "string" } }),
  ApiQuery({ name: "from", required: false, schema: { type: "string", format: "date-time" } }),
  ApiQuery({ name: "to", required: false, schema: { type: "string", format: "date-time" } }),
  ApiQuery({ name: "minDuration", required: false, schema: { type: "string" } }),
  ApiQuery({ name: "maxDuration", required: false, schema: { type: "string" } }),
  ApiQuery({ name: "error", required: false, schema: { type: "string" } }),
  ApiQuery({ name: "step", required: false, schema: { type: "string" } }),
  ApiQuery({ name: "input", required: false, schema: { type: "string" } }),
];

/** What the admin API of an environment says of its workflows, its engine and its runs. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class EnvironmentRunsController {
  constructor(
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
  ) {}

  /** The revision of the admin API the environment serves, and what it adds. */
  @Route.get(":projectId/environments/:environmentId/meta", {
    returns: { relayed: adminMetaSchema, id: "AdminMeta" },
  })
  @OnAnEnvironment()
  async readEnvironmentMeta(@Param({ schema: environmentParamsSchema }) params: EnvironmentParams) {
    return this.health.read(params, (target) => this.admin.meta(target));
  }

  /** Its workflows, with the active runs only from revision 1: the full count reads every run. */
  @Route.get(":projectId/environments/:environmentId/workflows", {
    returns: { relayed: adminWorkflowsSchema, id: "AdminWorkflows" },
  })
  @OnAnEnvironment()
  async listEnvironmentWorkflows(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
  ) {
    const { workflows } = await this.health.read(params, (target) => this.admin.workflows(target));
    return { workflows };
  }

  /** How its engine is doing: from revision 1, a 424 `outdated` before. */
  @Route.get(":projectId/environments/:environmentId/engine", {
    returns: { relayed: adminEngineSchema, id: "AdminEngine" },
  })
  @OnAnEnvironment()
  async readEnvironmentEngine(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
  ) {
    return this.health.read(params, async (target) => {
      await this.admin.require(target, "engine");
      return this.admin.get(target, "engine", adminEngineSchema);
    });
  }

  /** Revision 25: how the calls of the workflows run in the request ended, over the last hours. */
  @Route.get(":projectId/environments/:environmentId/calls", {
    returns: { relayed: adminCallsSchema, id: "AdminCalls" },
  })
  @OnAnEnvironment()
  async listEnvironmentCalls(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
  ) {
    return this.health.read(params, async (target) => {
      await this.admin.require(target, "calls");
      return this.admin.get(target, "calls", adminCallsSchema);
    });
  }

  /** Revision 25: why the last calls of a workflow were refused or failed, the newest first. */
  @Route.get(":projectId/environments/:environmentId/calls/problems", {
    returns: { relayed: adminCallProblemsSchema, id: "AdminCallProblems" },
  })
  @OnAnEnvironment()
  @ApiQuery({ name: "workflow", required: true, schema: { type: "string" } })
  async listEnvironmentCallProblems(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Query({ schema: callProblemsQuerySchema }) query: CallProblemsQuery,
  ) {
    return this.health.read(params, async (target) => {
      await this.admin.require(target, "calls");
      return this.admin.get(target, "calls/problems", adminCallProblemsSchema, {
        query: asQuery(query),
      });
    });
  }

  /** A 400 of the project, a filter it refuses, is answered as a 400. */
  @Route.get(":projectId/environments/:environmentId/runs", {
    returns: { relayed: adminRunsSchema, id: "AdminRuns" },
  })
  @OnAnEnvironment()
  @applyDecorators(...RUN_CONDITIONS)
  @ApiQuery({ name: "sort", required: false, schema: { type: "string", enum: [...RUN_SORTS] } })
  @ApiQuery({ name: "order", required: false, schema: { type: "string", enum: ["asc", "desc"] } })
  @ApiQuery({ name: "after", required: false, schema: { type: "string", format: "uuid" } })
  @ApiQuery({
    name: "limit",
    required: false,
    schema: { type: "integer", minimum: 1, maximum: MAX_RUNS_PER_PAGE },
  })
  async listEnvironmentRuns(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Query({ schema: runsQuerySchema }) query: RunsQuery,
  ) {
    return this.health.read(params, async (target) => {
      if (needsRevision3(query)) {
        await this.admin.require(target, "runs.filters");
      }
      return this.admin.get(target, "runs", adminRunsSchema, {
        query: asQuery(query),
        on400: "relay",
      });
    });
  }

  /** Revision 3: how many runs a filter keeps by status, by workflow and by version. */
  @Route.get(":projectId/environments/:environmentId/runs/facets", {
    returns: { relayed: adminRunFacetsSchema, id: "AdminRunFacets" },
  })
  @OnAnEnvironment()
  @applyDecorators(...RUN_CONDITIONS)
  async readEnvironmentRunFacets(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Query({ schema: runConditionsSchema }) query: RunConditions,
  ) {
    return this.health.read(params, async (target) => {
      await this.admin.require(target, "runs.facets");
      return this.admin.get(target, "runs/facets", adminRunFacetsSchema, {
        query: asQuery(query),
        on400: "relay",
      });
    });
  }

  @Route.get(":projectId/environments/:environmentId/runs/:runId", {
    returns: { relayed: adminRunSchema, id: "AdminRun" },
  })
  @OnAnEnvironment("runId")
  async readEnvironmentRun(@Param({ schema: runParamsSchema }) params: RunParams) {
    return this.health.read(params, (target) =>
      this.admin.get(target, `runs/${params.runId}`, adminRunSchema, { on404: "resource" }),
    );
  }

  @Route.get(":projectId/environments/:environmentId/runs/:runId/steps/:key", {
    returns: { relayed: adminStepSchema, id: "AdminStep" },
  })
  @OnAnEnvironment("runId")
  @ApiParam({ name: "key", required: true, schema: { type: "string" } })
  async readEnvironmentStep(@Param({ schema: stepParamsSchema }) params: StepParams) {
    const path = `runs/${params.runId}/steps/${encodeURIComponent(params.key)}`;
    return this.health.read(params, (target) =>
      this.admin.get(target, path, adminStepSchema, { on404: "resource" }),
    );
  }
}
