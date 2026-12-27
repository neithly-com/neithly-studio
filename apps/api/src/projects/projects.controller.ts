import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  SerializeOptions,
  StreamableFile,
  UseFilters,
} from "@nestjs/common";
import {
  ApiFailedDependencyResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import type { AdminTarget } from "@repo/environment-reader";
import { asQuery, routesOf } from "@repo/environment-reader";
import {
  applicationRoutesSchema,
  adminDeletedSchema,
  adminLogsQuerySchema,
  adminLogsSchema,
  adminMetricsQuerySchema,
  adminMetricsSchema,
  adminInsertedRowsSchema,
  adminRowSchema,
  adminRowsSchema,
  adminTablesSchema,
  createProjectSchema,
  deleteRowsSchema,
  environmentErrorSchema,
  environmentHealthSchema,
  environmentPlanSchema,
  environmentVariablesSchema,
  environmentSchema,
  filteredColumns,
  filtersUseGroups,
  filtersUseIn,
  insertRowSchema,
  insertRowsSchema,
  PROJECT_IMAGE_KINDS,
  projectImageSchema,
  projectSchema,
  projectsSchema,
  renameProjectSchema,
  LOG_LEVELS,
  METRIC_WINDOWS,
  MAX_LOG_LINES,
  MAX_ROWS,
  rowsQuerySchema,
  saveEnvironmentSchema,
  tableNameSchema,
  updateRowSchema,
  servesAdmin,
} from "@repo/schemas";
import { z } from "zod";

import { ProjectAccess } from "#src/accounts/project-access";
import { AdminRole, ForReaders, type SignedInRequest } from "#src/accounts/signed-in.guard";
import { AdminClient, EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { documentationPage } from "#src/projects/environments/documentation-page";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { EnvironmentVariablesService } from "#src/projects/environments/environment-variables.service";
import { OnAnEnvironment, readByBrowser } from "#src/projects/environments/on-an-environment";
import { SecretColumnsService } from "#src/projects/environments/secret-columns.service";
import { invalid, OnAProject } from "#src/projects/on-a-project";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { RepositoryService } from "#src/projects/repository/repository.service";
import { refuse } from "#src/refusals";

const projectParams = z.object({ projectId: z.uuid() });
const projectImageParams = projectParams.extend({ kind: z.enum(PROJECT_IMAGE_KINDS) });

/** What a route sets on its answer beside its body: no more of Express than that. */
interface HeadersAnswer {
  setHeader(name: string, value: string): unknown;
}

/** What the route of an image sets on its answer. */
interface ImageAnswer extends HeadersAnswer {
  status(code: number): unknown;
}
const environmentParams = projectParams.extend({ environmentId: z.uuid() });
const deploymentParams = environmentParams.extend({ applicationId: z.uuid() });
const tableParams = environmentParams.extend({ table: tableNameSchema });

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

/**
 * A route that relays what the admin API of an environment answers about it. It is not
 * serialized again: AdminClient.get gives what `schema` read of the answer, and nothing else.
 */
const RelaysAnEnvironment = (schema: z.ZodType, id: string, ...more: string[]) =>
  applyDecorators(OnAnEnvironment(...more), ApiOkResponse({ standardSchema: schema.meta({ id }) }));

/**
 * A route that sends a write to the admin API of an environment (revision 6, the rows of a table):
 * refused in a protected environment before the project is asked.
 */
const WritesAnEnvironment = (schema: z.ZodType, id: string, created = false) =>
  applyDecorators(
    readByBrowser,
    OnAProject(
      "No such project or environment, or no such table or row in it",
      "projectId",
      "environmentId",
    ),
    ApiParam({ name: "table", required: true, schema: { type: "string" } }),
    ApiForbiddenResponse({
      description:
        "The environment is protected, or its API does not write its data (ADMIN_DATA_WRITES)",
    }),
    ApiFailedDependencyResponse({
      description: "The environment does not answer, refuses the key, or answers otherwise",
      standardSchema: environmentErrorSchema.meta({ id: "EnvironmentError" }),
    }),
    created
      ? ApiCreatedResponse({ standardSchema: schema.meta({ id }) })
      : ApiOkResponse({ standardSchema: schema.meta({ id }) }),
  );

/**
 * The projects of the platform, their environments, and what each environment's admin API says
 * of its runs: the platform relays it, with the key it keeps sealed.
 */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class ProjectsController {
  constructor(
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(EnvironmentVariablesService)
    private readonly variables: EnvironmentVariablesService,
    @Inject(ProjectAccess) private readonly access: ProjectAccess,
    @Inject(SecretColumnsService) private readonly secrets: SecretColumnsService,
  ) {}

  @Get()
  @SerializeOptions({ schema: projectsSchema })
  @ApiOkResponse({ standardSchema: projectsSchema.meta({ id: "Projects" }) })
  async listProjects(@Req() request: SignedInRequest) {
    return { projects: await this.projects.list(await this.access.reachOf(request.account)) };
  }

  /**
   * A project, its applications if the form gives them, and its four environments (Local, Dev,
   * Staging, Production), in one transaction. Without an identifier, the platform computes one from
   * the name. For the admins (ADR 0066), with a key too.
   */
  @Post()
  @AdminRole()
  @SerializeOptions({ schema: projectSchema })
  @ApiCreatedResponse({ standardSchema: projectSchema.meta({ id: "Project" }) })
  @ApiConflictResponse({ description: "The identifier or the name given is taken" })
  @ApiForbiddenResponse({ description: "Only an admin makes a project" })
  @invalid
  createProject(@Body({ schema: createProjectSchema }) body: z.output<typeof createProjectSchema>) {
    return this.projects.create(body);
  }

  /**
   * Says the viewer opened the project (ADR 0079): a reader too, though it writes. An API key
   * does not count, so that a script is not named on the card.
   */
  @Post(":projectId/opened")
  @ForReaders()
  @HttpCode(204)
  @OnAProject("No such project", "projectId")
  @ApiNoContentResponse({ description: "Kept" })
  async recordProjectOpened(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Req() request: SignedInRequest,
  ) {
    if (request.viaKey) return;
    await this.projects.recordOpened(projectId, request.account?.id);
  }

  /** The banner image or the icon image of a project: its bytes, as they were set. */
  @Get(":projectId/images/:kind")
  @OnAProject("No such project, or it has no such image", "projectId")
  @ApiProduces("image/png", "image/jpeg", "image/webp", "image/gif")
  @ApiResponse({ status: 200, description: "The image" })
  @ApiResponse({ status: 304, description: "The browser has this image already (its ETag)" })
  async readProjectImage(
    @Param({ schema: projectImageParams }) { projectId, kind }: z.output<typeof projectImageParams>,
    @Headers("if-none-match") seen: string | undefined,
    @Res({ passthrough: true }) answer: ImageAnswer,
  ) {
    const image = await this.projects.image(projectId, kind);
    const etag = `"${image.updatedAt.getTime()}"`;
    answer.setHeader("ETag", etag);
    answer.setHeader("Cache-Control", "private, no-cache");
    answer.setHeader("X-Content-Type-Options", "nosniff");
    answer.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    if (seen?.split(",").some((tag) => tag.trim() === etag)) {
      answer.status(304);
      return undefined;
    }
    return new StreamableFile(image.data, { type: image.contentType, length: image.data.length });
  }

  /** Sets the banner image or the icon image, replacing the one there was. */
  @Put(":projectId/images/:kind")
  @OnAProject("No such project", "projectId")
  @SerializeOptions({ schema: projectSchema })
  @ApiOkResponse({ standardSchema: projectSchema })
  setProjectImage(
    @Param({ schema: projectImageParams }) { projectId, kind }: z.output<typeof projectImageParams>,
    @Body({ schema: projectImageSchema }) body: z.output<typeof projectImageSchema>,
  ) {
    return this.projects.setImage(projectId, kind, body);
  }

  /** Takes the banner image or the icon image away. */
  @Delete(":projectId/images/:kind")
  @OnAProject("No such project", "projectId")
  @SerializeOptions({ schema: projectSchema })
  @ApiOkResponse({ standardSchema: projectSchema })
  removeProjectImage(
    @Param({ schema: projectImageParams }) { projectId, kind }: z.output<typeof projectImageParams>,
  ) {
    return this.projects.removeImage(projectId, kind);
  }

  @Patch(":projectId")
  @OnAProject("No such project", "projectId")
  @SerializeOptions({ schema: projectSchema })
  @ApiOkResponse({ standardSchema: projectSchema })
  @ApiConflictResponse({ description: "Another project has the name given" })
  async renameProject(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
    @Body({ schema: renameProjectSchema }) body: z.output<typeof renameProjectSchema>,
    @Req() request: SignedInRequest,
  ) {
    const reach = await this.access.reachOf(request.account);
    return this.projects.rename(projectId, body, reach);
  }

  @Delete(":projectId")
  @AdminRole()
  @HttpCode(204)
  @OnAProject("No such project", "projectId")
  @ApiNoContentResponse({ description: "Removed, with its environments and its workspace" })
  @ApiForbiddenResponse({ description: "Only an admin deletes a project" })
  @ApiServiceUnavailableResponse({
    description: "The executor, which holds its workspace, does not answer: nothing is removed",
  })
  async deleteProject(
    @Param({ schema: projectParams }) { projectId }: z.output<typeof projectParams>,
  ) {
    await this.repositories.forget(projectId);
    await this.projects.remove(projectId);
  }

  /**
   * Its name, and what it deploys of each application: a key left out stays, at its address. The
   * four environments of a project come and go with it: none is added or deleted alone.
   */
  @Put(":projectId/environments/:environmentId")
  @OnAProject("No such environment in this project", "projectId", "environmentId")
  @SerializeOptions({ schema: environmentSchema })
  @ApiOkResponse({ standardSchema: environmentSchema.meta({ id: "Environment" }) })
  @ApiConflictResponse({
    description: "The project has an environment of that name, or its applications changed",
  })
  @ApiForbiddenResponse({
    description:
      "Only an admin takes the protection of an environment away, and changes the admin key or an address of Production",
  })
  @ApiServiceUnavailableResponse({
    description:
      "Dev: the executor does not answer, or has no bases for it (dev_unavailable); nothing is saved",
  })
  async saveEnvironment(
    @Param({ schema: environmentParams }) params: z.output<typeof environmentParams>,
    @Body({ schema: saveEnvironmentSchema }) body: z.output<typeof saveEnvironmentSchema>,
    @Req() request: SignedInRequest,
  ) {
    try {
      // Closed unless the guard found an admin: no route is reached without an account (ADR 0088).
      const isAdmin = request.account?.role === "admin";
      return await this.projects.saveEnvironment(params.projectId, params.environmentId, body, {
        isAdmin,
      });
    } finally {
      // Another key, address or branch: the health read with the old ones is not shared again.
      // After a failure too, which may come once the save is committed.
      this.health.forgetHealth(params.environmentId);
    }
  }

  /** Revision 6: the tables of the code of the project, which its APIs share, and their keys. */
  @Get(":projectId/environments/:environmentId/tables")
  @RelaysAnEnvironment(adminTablesSchema, "AdminTables")
  async readEnvironmentTables(
    @Param({ schema: environmentParams }) params: z.output<typeof environmentParams>,
  ) {
    return this.health.read(params, async (target) => {
      await this.admin.require(target, "tables");
      const [described, secret] = await Promise.all([
        this.admin.get(target, "tables", adminTablesSchema),
        this.secrets.of(params),
      ]);
      // A secret column is private whatever its code says: the console starts it hidden.
      return {
        ...described,
        tables: described.tables.map((table) => {
          const names = secret.get(table.name);
          if (names === undefined) return table;
          return {
            ...table,
            columns: table.columns.map((column) =>
              names.has(column.name) ? { ...column, private: true } : column,
            ),
          };
        }),
      };
    });
  }

  /**
   * Revision 6: a page of the rows of a table. A table the code does not declare is a 404; a
   * column or a value the project refuses, a 400.
   */
  @Get(":projectId/environments/:environmentId/tables/:table/rows")
  @RelaysAnEnvironment(adminRowsSchema, "AdminRows")
  @ApiParam({ name: "table", required: true, schema: { type: "string" } })
  @ApiQuery({
    name: "limit",
    required: false,
    schema: { type: "integer", minimum: 1, maximum: MAX_ROWS },
  })
  @ApiQuery({ name: "offset", required: false, schema: { type: "integer", minimum: 0 } })
  @ApiQuery({ name: "sort", required: false, schema: { type: "string" } })
  @ApiQuery({ name: "order", required: false, schema: { type: "string", enum: ["asc", "desc"] } })
  @ApiQuery({
    name: "columns",
    required: false,
    description: "The only columns to give, by name and comma (at most ten): `id,name`",
    schema: { type: "string" },
  })
  @ApiQuery({
    name: "filter",
    required: false,
    description: 'The filters, all kept, in JSON: [{"column":"status","op":"eq","value":"paid"}]',
    schema: { type: "string" },
  })
  async listEnvironmentRows(
    @Param({ schema: tableParams }) params: z.output<typeof tableParams>,
    @Query({ schema: rowsQuerySchema }) query: z.output<typeof rowsQuerySchema>,
    @Req() request: SignedInRequest,
  ) {
    return this.health.read(params, async (target) => {
      await this.admin.require(target, "tables");
      if (filtersUseIn(query.filter)) await this.admin.require(target, "rows.in");
      if (filtersUseGroups(query.filter)) await this.admin.require(target, "rows.groups");
      // The secret columns go to nobody; a reader is kept from the private ones too.
      const hidden = new Set([
        ...((await this.secrets.of(params)).get(params.table) ?? []),
        ...(request.account?.role === "reader"
          ? await this.privateColumns(target, params.table)
          : []),
      ]);
      // A sort or a filter on a column says what it holds, row after row; a column asked for by
      // name is refused the same way rather than left out, so that a label is never silently empty.
      const wanted = query.columns?.split(",");
      if (
        [query.sort, ...filteredColumns(query.filter), ...(wanted ?? [])].some(
          (name) => name && hidden.has(name),
        )
      ) {
        throw refuse.forbidden(
          "private_column",
          "This column is not given: it is private or secret",
        );
      }
      // `columns` is asked of the tool only: the application is not given it.
      const forTheApp = { ...query, columns: undefined };
      const page = await this.admin.get(target, `tables/${params.table}/rows`, adminRowsSchema, {
        query: asQuery(forTheApp),
        on404: "resource",
        on400: "relay",
      });
      if (hidden.size === 0 && wanted === undefined) return page;
      const shown = page.rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).filter(
            ([name]) => !hidden.has(name) && (wanted === undefined || wanted.includes(name)),
          ),
        ),
      );
      return { ...page, rows: shown };
    });
  }

  /** The columns the code of an application marks private (revision 23) in one of its tables. */
  private async privateColumns(target: AdminTarget, table: string) {
    const { tables } = await this.admin.get(target, "tables", adminTablesSchema);
    const columns = tables.find((each) => each.name === table)?.columns ?? [];
    return new Set(columns.flatMap((column) => (column.private ? [column.name] : [])));
  }

  /**
   * Revision 6: a row added to a table, a column left out taking its default. Refused in a
   * protected environment (403) before the project is asked, and by a project whose API does not
   * write its data (ADMIN_DATA_WRITES). Sent once, as every write: EnvironmentReader.write.
   */
  @Post(":projectId/environments/:environmentId/tables/:table/rows")
  @HttpCode(201)
  @WritesAnEnvironment(adminRowSchema, "AdminRow", true)
  insertEnvironmentRow(
    @Param({ schema: tableParams }) params: z.output<typeof tableParams>,
    @Body({ schema: insertRowSchema }) body: z.output<typeof insertRowSchema>,
  ) {
    return this.writeRows(params, "POST", body, adminRowSchema);
  }

  /**
   * Revision 15: rows added to a table, all or none: the project's refusal says which row
   * (« Row 3: … »). Refused as a row is, and by a project before revision 15 (424 `outdated`).
   */
  @Post(":projectId/environments/:environmentId/tables/:table/rows/batch")
  @HttpCode(201)
  @WritesAnEnvironment(adminInsertedRowsSchema, "AdminInsertedRows", true)
  insertEnvironmentRows(
    @Param({ schema: tableParams }) params: z.output<typeof tableParams>,
    @Body({ schema: insertRowsSchema }) body: z.output<typeof insertRowsSchema>,
  ) {
    return this.writeRows(params, "POST", body, adminInsertedRowsSchema, "rows.batch");
  }

  /** Revision 6: a row changed, named by its primary key: none such is a 404. */
  @Patch(":projectId/environments/:environmentId/tables/:table/rows")
  @WritesAnEnvironment(adminRowSchema, "AdminRow")
  updateEnvironmentRow(
    @Param({ schema: tableParams }) params: z.output<typeof tableParams>,
    @Body({ schema: updateRowSchema }) body: z.output<typeof updateRowSchema>,
  ) {
    return this.writeRows(params, "PATCH", body, adminRowSchema);
  }

  /** Revision 6: rows deleted, each named by its primary key, and how many were. */
  @Delete(":projectId/environments/:environmentId/tables/:table/rows")
  @WritesAnEnvironment(adminDeletedSchema, "AdminDeleted")
  deleteEnvironmentRows(
    @Param({ schema: tableParams }) params: z.output<typeof tableParams>,
    @Body({ schema: deleteRowsSchema }) body: z.output<typeof deleteRowsSchema>,
  ) {
    return this.writeRows(params, "DELETE", body, adminDeletedSchema);
  }

  /**
   * How each application of the environment answers, and its runs split between them: read by
   * one API, the next one when it fails. Never a 424: what failed is the state of each.
   */
  @Get(":projectId/environments/:environmentId/health")
  @OnAProject("No such environment in this project", "projectId", "environmentId")
  @readByBrowser
  @SerializeOptions({ schema: environmentHealthSchema })
  @ApiOkResponse({ standardSchema: environmentHealthSchema.meta({ id: "EnvironmentHealth" }) })
  readEnvironmentHealth(
    @Param({ schema: environmentParams }) params: z.output<typeof environmentParams>,
  ) {
    return this.health.health(params);
  }

  /**
   * The routes an API of the environment serves, as the OpenAPI it serves says: what each takes,
   * gives and is for. Read without its key: the document is public.
   */
  @Get(":projectId/environments/:environmentId/applications/:applicationId/routes")
  @RelaysAnEnvironment(applicationRoutesSchema, "ApplicationRoutes", "applicationId")
  @SerializeOptions({ schema: applicationRoutesSchema })
  async readApplicationRoutes(
    @Param({ schema: deploymentParams }) params: z.output<typeof deploymentParams>,
  ) {
    const document = await this.openApiOf(params);
    return { readAt: new Date().toISOString(), routes: routesOf(document) };
  }

  /**
   * The documentation of an API of the environment as a page, for the people signed in to the tool:
   * the console links it for Dev, whose address only the server of the tool reaches (ADR 0020).
   */
  @Get(":projectId/environments/:environmentId/applications/:applicationId/documentation")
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
  @ApiResponse({ status: 200, description: "The page" })
  async readApplicationDocumentation(
    @Param({ schema: deploymentParams }) params: z.output<typeof deploymentParams>,
    @Res({ passthrough: true }) answer: HeadersAnswer,
  ) {
    const { html, policy } = documentationPage(await this.openApiOf(params));
    answer.setHeader("Content-Type", "text/html; charset=utf-8");
    answer.setHeader("Content-Security-Policy", policy);
    answer.setHeader("Cache-Control", "private, no-store");
    return html;
  }

  private async openApiOf(params: z.output<typeof deploymentParams>) {
    const deployed = (await this.projects.deployed(params)).find(
      (item) => item.applicationId === params.applicationId,
    );
    if (!(deployed && servesAdmin(deployed))) {
      throw refuse.notFound("no_api_deployed", "No API of this id is deployed in this environment");
    }
    // A production API opens its documentation to its admin key only: sent in the header, as the
    // admin API takes it. None kept (or one that no longer fits the address): asked without, as an
    // API generated before still answers anyone.
    const key = (await deployed.target().catch(() => undefined))?.key;
    return this.admin.openApi(deployed.url, { dev: deployed.dev, ...(key ? { key } : {}) });
  }

  /**
   * Revision 9: what an API of the environment measures of itself since it started, in memory: its
   * process, and its requests by route, by minute over the last hour or by hour over 24 h.
   */
  @Get(":projectId/environments/:environmentId/applications/:applicationId/metrics")
  @RelaysAnEnvironment(adminMetricsSchema, "AdminMetrics", "applicationId")
  @ApiQuery({
    name: "window",
    required: false,
    description: "The last hour by minute, or the last 24 hours by hour: the hour when not given",
    schema: { type: "string", enum: [...METRIC_WINDOWS] },
  })
  async readApplicationMetrics(
    @Param({ schema: deploymentParams }) params: z.output<typeof deploymentParams>,
    @Query({ schema: adminMetricsQuerySchema }) query: z.output<typeof adminMetricsQuerySchema>,
  ) {
    return this.health.application(params, params.applicationId, async (target) => {
      await this.admin.require(target, "metrics");
      return this.admin.get(target, "metrics", adminMetricsSchema, { query: asQuery(query) });
    });
  }

  /** Revision 9: the last lines an API of the environment wrote, oldest first, in memory. */
  @Get(":projectId/environments/:environmentId/applications/:applicationId/logs")
  @RelaysAnEnvironment(adminLogsSchema, "AdminLogs", "applicationId")
  @applyDecorators(...LOG_QUERY)
  async readApplicationLogs(
    @Param({ schema: deploymentParams }) params: z.output<typeof deploymentParams>,
    @Query({ schema: adminLogsQuerySchema }) query: z.output<typeof adminLogsQuerySchema>,
  ) {
    return this.health.application(params, params.applicationId, async (target) => {
      await this.admin.require(target, "logs");
      return this.admin.get(target, "logs", adminLogsSchema, { query: asQuery(query) });
    });
  }

  /** What each API of the environment says it runs: read now, or kept from its last answer. */
  @Get(":projectId/environments/:environmentId/plan")
  @OnAProject("No such environment in this project", "projectId", "environmentId")
  @readByBrowser
  @SerializeOptions({ schema: environmentPlanSchema })
  @ApiOkResponse({ standardSchema: environmentPlanSchema.meta({ id: "EnvironmentPlan" }) })
  readEnvironmentPlan(
    @Param({ schema: environmentParams }) params: z.output<typeof environmentParams>,
  ) {
    return this.health.plan(params);
  }

  /**
   * Which variables each API of the environment lacks of what its code expects: their names, never
   * a value (ADR 0043). Read against the `.env.example` of the branch the environment runs.
   */
  @Get(":projectId/environments/:environmentId/variables")
  @OnAProject("No such environment in this project", "projectId", "environmentId")
  @readByBrowser
  @SerializeOptions({ schema: environmentVariablesSchema })
  @ApiOkResponse({
    standardSchema: environmentVariablesSchema.meta({ id: "EnvironmentVariables" }),
  })
  readEnvironmentVariables(
    @Param({ schema: environmentParams }) params: z.output<typeof environmentParams>,
  ) {
    return this.variables.read(params);
  }

  /** A write of the rows of a table: refused in a protected environment, then sent once. */
  private async writeRows<Schema extends z.ZodType>(
    params: z.output<typeof tableParams>,
    method: "POST" | "PATCH" | "DELETE",
    body: unknown,
    schema: Schema,
    /** Revision 15: rows added by the hundred, at their own address. */
    batch?: "rows.batch",
  ): Promise<z.output<Schema>> {
    await this.projects.refuseProtected(params);
    return this.health.write(params, async (target) => {
      await this.admin.require(target, "tables");
      if (batch) await this.admin.require(target, batch);
      const path = `tables/${params.table}/rows${batch ? "/batch" : ""}`;
      const sent = await this.admin.send(target, method, path, body, schema);
      // The row a write answers with is a read of it: without its secret columns.
      const secret = (await this.secrets.of(params)).get(params.table);
      return secret === undefined ? sent : withoutColumns(sent, secret);
    });
  }
}

/** A write's answer (`{ row }` or `{ rows }`) without the columns in `names`. */
function withoutColumns<Answer>(answer: Answer, names: ReadonlySet<string>): Answer {
  const strip = (row: unknown) =>
    typeof row === "object" && row !== null
      ? Object.fromEntries(Object.entries(row).filter(([name]) => !names.has(name)))
      : row;
  if (typeof answer !== "object" || answer === null) return answer;
  const body = answer as Record<string, unknown>;
  if ("row" in body) return { ...body, row: strip(body["row"]) } as Answer;
  if (Array.isArray(body["rows"])) return { ...body, rows: body["rows"].map(strip) } as Answer;
  return answer;
}
