import { applyDecorators, Controller, Inject, Param, Query, UseFilters } from "@nestjs/common";
import { ApiQuery, ApiTags } from "@nestjs/swagger";
import { asQuery } from "@repo/environment-reader";
import {
  adminDurationStatsSchema,
  adminErrorStatsSchema,
  adminRunStatsSchema,
  adminStepStatsSchema,
  type EnvironmentParams,
  environmentParamsSchema,
  MAX_STAT_ROWS,
  type RankedStatsQuery,
  rankedStatsQuerySchema,
  STAT_BUCKETS,
  type StatsQuery,
  statsQuerySchema,
  type StepStatsQuery,
  stepStatsQuerySchema,
} from "@repo/schemas";
import type { z } from "zod";

import { AdminClient, EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { OnAnEnvironment } from "#src/projects/environments/on-an-environment";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** Revision 8: the window of the statistics, its buckets from `from` on. */
const STAT_WINDOW = [
  ApiQuery({
    name: "from",
    required: true,
    description: "Where the window starts, and its first bucket",
    schema: { type: "string", format: "date-time" },
  }),
  ApiQuery({
    name: "to",
    required: false,
    description: "Where it ends: now by the clock of the project when not given",
    schema: { type: "string", format: "date-time" },
  }),
  ApiQuery({
    name: "workflow",
    required: false,
    description: "One slug, or several with commas",
    schema: { type: "string" },
  }),
];
const STAT_BUCKET = ApiQuery({
  name: "bucket",
  required: false,
  description: "The size of each bucket: an hour when not given",
  schema: { type: "string", enum: [...STAT_BUCKETS] },
});
const STAT_LIMIT = ApiQuery({
  name: "limit",
  required: false,
  schema: { type: "integer", minimum: 1, maximum: MAX_STAT_ROWS },
});

/** Revision 8: the statistics of the runs of an environment, read from its admin API. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class EnvironmentStatsController {
  constructor(
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
  ) {}

  /**
   * The runs started in each bucket of a window, by workflow and by how they ended so far. A
   * window the project refuses (it ends before it starts, too many buckets) is a 400.
   */
  @Route.get(":projectId/environments/:environmentId/stats/runs", {
    returns: { relayed: adminRunStatsSchema, id: "AdminRunStats" },
  })
  @OnAnEnvironment()
  @applyDecorators(...STAT_WINDOW, STAT_BUCKET)
  async readEnvironmentRunStats(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Query({ schema: statsQuerySchema }) query: StatsQuery,
  ) {
    return this.stats(params, "stats/runs", adminRunStatsSchema, query);
  }

  /** How long the runs of each bucket lasted once ended, in all and active. */
  @Route.get(":projectId/environments/:environmentId/stats/durations", {
    returns: { relayed: adminDurationStatsSchema, id: "AdminDurationStats" },
  })
  @OnAnEnvironment()
  @applyDecorators(...STAT_WINDOW, STAT_BUCKET)
  async readEnvironmentDurationStats(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Query({ schema: statsQuerySchema }) query: StatsQuery,
  ) {
    return this.stats(params, "stats/durations", adminDurationStatsSchema, query);
  }

  /** The slowest steps of the code in a window, by their 95th percentile. */
  @Route.get(":projectId/environments/:environmentId/stats/steps", {
    returns: { relayed: adminStepStatsSchema, id: "AdminStepStats" },
  })
  @OnAnEnvironment()
  @applyDecorators(...STAT_WINDOW, STAT_LIMIT)
  async readEnvironmentStepStats(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Query({ schema: stepStatsQuerySchema }) query: StepStatsQuery,
  ) {
    return this.stats(params, "stats/steps", adminStepStatsSchema, query);
  }

  /** The failures of a window, grouped by workflow, step and error. */
  @Route.get(":projectId/environments/:environmentId/stats/errors", {
    returns: { relayed: adminErrorStatsSchema, id: "AdminErrorStats" },
  })
  @OnAnEnvironment()
  @applyDecorators(...STAT_WINDOW, STAT_BUCKET, STAT_LIMIT)
  async readEnvironmentErrorStats(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
    @Query({ schema: rankedStatsQuerySchema }) query: RankedStatsQuery,
  ) {
    return this.stats(params, "stats/errors", adminErrorStatsSchema, query);
  }

  /** A read of a window: refused before the project is asked if it has no statistics. */
  private stats<Schema extends z.ZodType>(
    params: EnvironmentParams,
    path: string,
    schema: Schema,
    query: StatsQuery | StepStatsQuery | RankedStatsQuery,
  ) {
    return this.health.read(params, async (target) => {
      await this.admin.require(target, "stats");
      return this.admin.get(target, path, schema, { query: asQuery(query), on400: "relay" });
    });
  }
}
