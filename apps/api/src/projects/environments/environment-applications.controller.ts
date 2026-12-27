import {
  applyDecorators,
  Controller,
  HttpException,
  Inject,
  Logger,
  Param,
  Query,
  Res,
  UseFilters,
} from "@nestjs/common";
import { ApiFailedDependencyResponse, ApiProduces, ApiQuery, ApiTags } from "@nestjs/swagger";
import { asQuery, routesOf } from "@repo/environment-reader";
import {
  type AdminLogsQuery,
  adminLogsQuerySchema,
  adminLogsSchema,
  type AdminMetricsQuery,
  adminMetricsQuerySchema,
  adminMetricsSchema,
  applicationRoutesSchema,
  type DeploymentParams,
  deploymentParamsSchema,
  environmentErrorSchema,
  LOG_LEVELS,
  MAX_LOG_LINES,
  METRIC_WINDOWS,
  servesAdmin,
} from "@repo/schemas";

import { messageOf } from "#src/projects/background";
import { AdminClient, EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { documentationPage } from "#src/projects/environments/documentation-page";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { OnAnEnvironment, readByBrowser } from "#src/projects/environments/on-an-environment";
import { OnAProject } from "#src/projects/on-a-project";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { KeyForAnotherAddress } from "#src/projects/repository/key-vault";
import { missing } from "#src/refusals";
import { Route } from "#src/routes/route";

/** What a route sets on its answer beside its body: no more of Express than that. */
interface HeadersAnswer {
  setHeader(name: string, value: string): unknown;
}

/** Revision 9: what the end of the log of an API is read by. */
const LOG_QUERY = [
  ApiQuery({
    name: "after",
    required: false,
    description: "The lines after this number: what came since the last read",
    schema: { type: "integer", minimum: 0 },
  }),
  ApiQuery({
    name: "level",
    required: false,
    description: "From this level up",
    schema: { type: "string", enum: [...LOG_LEVELS] },
  }),
  ApiQuery({
    name: "q",
    required: false,
    description: "Words of the line, in any case",
    schema: { type: "string", maxLength: 200 },
  }),
  ApiQuery({
    name: "traceId",
    required: false,
    description: "The lines of one trace: those of one request",
    schema: { type: "string", pattern: "^[0-9a-f]{32}$" },
  }),
  ApiQuery({
    name: "runId",
    required: false,
    description: "The lines that name this run",
    schema: { type: "string", format: "uuid" },
  }),
  ApiQuery({
    name: "limit",
    required: false,
    schema: { type: "integer", minimum: 1, maximum: MAX_LOG_LINES },
  }),
];

/** The APIs an environment deploys: their routes, their documentation, their measures and log. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class EnvironmentApplicationsController {
  private readonly logger = new Logger(EnvironmentApplicationsController.name);

  constructor(
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
  ) {}

  /**
   * The routes an API of the environment serves, as the OpenAPI it serves says: what each takes,
   * gives and is for. Read without its key: the document is public.
   */
  @Route.get(":projectId/environments/:environmentId/applications/:applicationId/routes", {
    returns: { schema: applicationRoutesSchema, id: "ApplicationRoutes" },
  })
  @OnAnEnvironment("applicationId")
  async readApplicationRoutes(@Param({ schema: deploymentParamsSchema }) params: DeploymentParams) {
    const document = await this.openApiOf(params);
    return { readAt: new Date().toISOString(), routes: routesOf(document) };
  }

  /**
   * The documentation of an API of the environment as a page, for the people signed in to the tool:
   * the console links it for Dev, whose address only the server of the tool reaches (ADR 0020).
   */
  @Route.get(":projectId/environments/:environmentId/applications/:applicationId/documentation", {
    returns: { raw: "The page" },
  })
  @readByBrowser
  @OnAProject(
    "No such project or environment, or no such API deployed in it",
    "projectId",
    "environmentId",
    "applicationId",
  )
  @ApiFailedDependencyResponse({
    description: "The environment does not answer, or answers otherwise",
    standardSchema: environmentErrorSchema.meta({ id: "EnvironmentError" }),
  })
  @ApiProduces("text/html")
  async readApplicationDocumentation(
    @Param({ schema: deploymentParamsSchema }) params: DeploymentParams,
    @Res({ passthrough: true }) answer: HeadersAnswer,
  ) {
    const { html, policy } = documentationPage(await this.openApiOf(params));
    answer.setHeader("Content-Type", "text/html; charset=utf-8");
    answer.setHeader("Content-Security-Policy", policy);
    answer.setHeader("Cache-Control", "private, no-store");
    return html;
  }

  private async openApiOf(params: DeploymentParams) {
    const deployed = (await this.projects.deployed(params)).find(
      (item) => item.applicationId === params.applicationId,
    );
    if (!(deployed && servesAdmin(deployed))) {
      throw missing("apiDeployed");
    }
    // A production API opens its documentation to its admin key only: sent in the header, as the
    // admin API takes it. None kept (or one that no longer fits the address): asked without, as an
    // API generated before still answers anyone.
    const key = await this.keyOf(deployed);
    return this.admin.openApi(deployed.url, { dev: deployed.dev, ...(key ? { key } : {}) });
  }

  /**
   * The admin key of a deployment, or none. No key kept and a key sealed for another address are
   * expected and say nothing; any other failure (a key that no longer opens, the database) is
   * logged, with its message and never the key, and the page is asked without it all the same.
   */
  private async keyOf(deployed: { target: () => Promise<{ key: string }> }) {
    try {
      return (await deployed.target()).key;
    } catch (error) {
      if (!(error instanceof HttpException || error instanceof KeyForAnotherAddress)) {
        this.logger.warn(`The key of an API cannot be read: ${messageOf(error)}`);
      }
      return undefined;
    }
  }

  /**
   * Revision 9: what an API of the environment measures of itself since it started, in memory: its
   * process, and its requests by route, by minute over the last hour or by hour over 24 h.
   */
  @Route.get(":projectId/environments/:environmentId/applications/:applicationId/metrics", {
    returns: { relayed: adminMetricsSchema, id: "AdminMetrics" },
  })
  @OnAnEnvironment("applicationId")
  @ApiQuery({
    name: "window",
    required: false,
    description: "The last hour by minute, or the last 24 hours by hour: the hour when not given",
    schema: { type: "string", enum: [...METRIC_WINDOWS] },
  })
  async readApplicationMetrics(
    @Param({ schema: deploymentParamsSchema }) params: DeploymentParams,
    @Query({ schema: adminMetricsQuerySchema }) query: AdminMetricsQuery,
  ) {
    return this.health.application(params, params.applicationId, async (target) => {
      await this.admin.require(target, "metrics");
      return this.admin.get(target, "metrics", adminMetricsSchema, { query: asQuery(query) });
    });
  }

  /** Revision 9: the last lines an API of the environment wrote, oldest first, in memory. */
  @Route.get(":projectId/environments/:environmentId/applications/:applicationId/logs", {
    returns: { relayed: adminLogsSchema, id: "AdminLogs" },
  })
  @OnAnEnvironment("applicationId")
  @applyDecorators(...LOG_QUERY)
  async readApplicationLogs(
    @Param({ schema: deploymentParamsSchema }) params: DeploymentParams,
    @Query({ schema: adminLogsQuerySchema }) query: AdminLogsQuery,
  ) {
    return this.health.application(params, params.applicationId, async (target) => {
      await this.admin.require(target, "logs");
      return this.admin.get(target, "logs", adminLogsSchema, { query: asQuery(query) });
    });
  }
}
