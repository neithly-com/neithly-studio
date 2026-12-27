import {
  applyDecorators,
  Body,
  Controller,
  Inject,
  Param,
  Query,
  UseFilters,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiFailedDependencyResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import { type AdminTarget, TEST_TIMEOUT_MS } from "@repo/environment-reader";
import {
  adminTestAnswerSchema,
  adminTestCreatedSchema,
  adminTestEmissionsSchema,
  type DeploymentParams,
  deploymentParamsSchema,
  environmentErrorSchema,
  type TestBreakpoints,
  type TestEmissionsQuery,
  type TestEmitEvent,
  type TestRequest,
  type TestResumeRun,
  type DeploymentRunParams,
  type TestStartRun,
  testBreakpointsSchema,
  testEmissionsQuerySchema,
  testEmitEventSchema,
  testRequestSchema,
  testResumeRunSchema,
  deploymentRunParamsSchema,
  testStartRunSchema,
} from "@repo/schemas";

import { AdminClient, EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { ProjectsService } from "#src/projects/projects.service";
import { Route } from "#src/routes/route";

/**
 * A route of the test mode of one API of an environment: the platform relays it to that app, for
 * Dev. Local answers it from the browser (ADR 0020); Staging and Production have none.
 */
const RelaysTheTestMode = (...more: string[]) =>
  applyDecorators(
    ...["projectId", "environmentId", "applicationId", ...more].map((name) =>
      ApiParam({ name, required: true, schema: { type: "string", format: "uuid" } }),
    ),
    ApiBadRequestResponse({ description: "An id, a query or a body that is invalid" }),
    ApiNotFoundResponse({
      description:
        "No such project, environment or API deployed in it; or what the app does not know: a workflow, an event, a run of another app",
    }),
    ApiForbiddenResponse({
      description:
        "Staging or Production, where the test mode does not run; or a protected environment",
    }),
    ApiConflictResponse({
      description:
        "Local, which the browser reads; a test mode that is not open there (Dev not deployed again since); or a run that is not stopped, or neither sleeps nor waits",
    }),
    ApiFailedDependencyResponse({
      description: "The environment does not answer, refuses the key, or answers otherwise",
      standardSchema: environmentErrorSchema.meta({ id: "EnvironmentError" }),
    }),
  );

/**
 * The test mode of Dev (revision 5 of the admin API, `/admin/v1/test`), relayed to one of its APIs
 * with the key the platform keeps: its breakpoints, the runs it starts, lets go on or moves on in
 * time, the events it emits, its database reset to its test data, a route of the app called. The
 * project opens it in Dev (ADMIN_TEST_MODE=on, given by the executor). Each write is sent once.
 */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter)
@Controller("projects/:projectId/environments/:environmentId/applications/:applicationId/test")
export class TestModeController {
  constructor(
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(ProjectsService) private readonly projects: ProjectsService,
  ) {}

  /** Its breakpoints, in the memory of the app: they go when it restarts. */
  @Route.get("breakpoints", { returns: { relayed: testBreakpointsSchema, id: "TestBreakpoints" } })
  @RelaysTheTestMode()
  listTestBreakpoints(@Param({ schema: deploymentParamsSchema }) params: Params) {
    return this.call(params, (target) =>
      this.admin.test(target, "breakpoints", { schema: testBreakpointsSchema }),
    );
  }

  /** Replaces them: each stops a run of its workflow before its step of that key. */
  @Route.put("breakpoints", { returns: { relayed: testBreakpointsSchema, id: "TestBreakpoints" } })
  @RelaysTheTestMode()
  setTestBreakpoints(
    @Param({ schema: deploymentParamsSchema }) params: Params,
    @Body({ schema: testBreakpointsSchema }) body: TestBreakpoints,
  ) {
    return this.call(params, (target) =>
      this.admin.test(target, "breakpoints", {
        method: "PUT",
        body,
        schema: testBreakpointsSchema,
        timeoutMs: TEST_TIMEOUT_MS,
      }),
    );
  }

  /** A run of a workflow the app runs, with this input: « Relancer avec la même entrée ». */
  @Route.post("runs", { returns: { relayed: adminTestCreatedSchema, id: "TestCreated" } })
  @RelaysTheTestMode()
  startTestRun(
    @Param({ schema: deploymentParamsSchema }) params: Params,
    @Body({ schema: testStartRunSchema }) body: TestStartRun,
  ) {
    return this.call(params, (target) =>
      this.admin.test(target, "runs", {
        method: "POST",
        body,
        schema: adminTestCreatedSchema,
        timeoutMs: TEST_TIMEOUT_MS,
      }),
    );
  }

  /** A run stopped at a breakpoint let go on: to its end, or (`step`) to its next step. */
  @Route.post("runs/:runId/resume", { returns: { none: "It goes on" } })
  @RelaysTheTestMode("runId")
  async resumeTestRun(
    @Param({ schema: deploymentRunParamsSchema }) params: DeploymentRunParams,
    @Body({ schema: testResumeRunSchema }) body: TestResumeRun,
  ) {
    await this.call(params, (target) =>
      this.admin.test(target, `runs/${params.runId}/resume`, {
        method: "POST",
        body,
        timeoutMs: TEST_TIMEOUT_MS,
      }),
    );
  }

  /** « Avancer le temps »: its sleep, its wait or its delay before a retry ends now. */
  @Route.post("runs/:runId/advance", { returns: { none: "Its time came" } })
  @RelaysTheTestMode("runId")
  async advanceTestRun(@Param({ schema: deploymentRunParamsSchema }) params: DeploymentRunParams) {
    await this.call(params, (target) =>
      this.admin.test(target, `runs/${params.runId}/advance`, {
        method: "POST",
        timeoutMs: TEST_TIMEOUT_MS,
      }),
    );
  }

  /** The emissions of the project: the last ones, or those after `after`, oldest first. */
  @Route.get("events", { returns: { relayed: adminTestEmissionsSchema, id: "TestEmissions" } })
  @RelaysTheTestMode()
  listTestEmissions(
    @Param({ schema: deploymentParamsSchema }) params: Params,
    @Query({ schema: testEmissionsQuerySchema }) query: TestEmissionsQuery,
  ) {
    return this.call(params, (target) =>
      this.admin.test(target, "events", {
        query: Object.fromEntries(
          Object.entries(query).flatMap(([name, value]) =>
            value === undefined ? [] : [[name, String(value)]],
          ),
        ),
        schema: adminTestEmissionsSchema,
      }),
    );
  }

  /** An event the app knows, emitted as its code would: « Envoyer un événement ». */
  @Route.post("events", { returns: { relayed: adminTestCreatedSchema, id: "TestCreated" } })
  @RelaysTheTestMode()
  emitTestEvent(
    @Param({ schema: deploymentParamsSchema }) params: Params,
    @Body({ schema: testEmitEventSchema }) body: TestEmitEvent,
  ) {
    return this.call(params, (target) =>
      this.admin.test(target, "events", {
        method: "POST",
        body,
        schema: adminTestCreatedSchema,
        timeoutMs: TEST_TIMEOUT_MS,
      }),
    );
  }

  /**
   * « Réinitialiser la base »: the tables of the project and the runs and emissions of its engine
   * emptied, then its test data written. In Dev, the data written there is gone with them.
   */
  @Route.post("reset", { returns: { none: "The database holds the test data only" } })
  @RelaysTheTestMode()
  async resetTestDatabase(@Param({ schema: deploymentParamsSchema }) params: Params) {
    await this.call(params, (target) =>
      this.admin.test(target, "reset", { method: "POST", timeoutMs: TEST_TIMEOUT_MS }),
    );
  }

  /** A route of the app called as a client would, and its answer: « Envoyer la requête ». */
  @Route.post("request", {
    returns: { relayed: adminTestAnswerSchema, id: "TestAnswer", status: 200 },
  })
  @RelaysTheTestMode()
  sendTestRequest(
    @Param({ schema: deploymentParamsSchema }) params: Params,
    @Body({ schema: testRequestSchema }) body: TestRequest,
  ) {
    return this.call(params, (target) =>
      this.admin.test(target, "request", {
        method: "POST",
        body,
        schema: adminTestAnswerSchema,
        ...(body.as !== undefined && { needs: "test.as" }),
        timeoutMs: TEST_TIMEOUT_MS,
      }),
    );
  }

  private call<T>(params: Params, call: (target: AdminTarget) => Promise<T>) {
    const { applicationId, ...environment } = params;
    // A Dev marked protected keeps its data as its row writes do: the test mode starts runs,
    // calls its routes and resets its database. Asked once the environment is one the test mode
    // runs on (Staging and Production keep their own 403), before the app is asked anything.
    return this.health.test(environment, applicationId, call, () =>
      this.projects.refuseProtected(
        environment,
        "This environment is protected: the test mode, which starts runs, calls its routes and resets its data, does not run here",
      ),
    );
  }
}

type Params = DeploymentParams;
