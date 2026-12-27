import { applyDecorators, Body, Controller, Inject, Param, UseFilters } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiFailedDependencyResponse,
  ApiNotFoundResponse,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import type { AdminTarget } from "@repo/environment-reader";
import {
  adminRunActedSchema,
  adminRunRelaunchedSchema,
  adminWorkflowEnabledSchema,
  type DeploymentParams,
  type DeploymentRunParams,
  deploymentRunParamsSchema,
  type DeploymentWorkflowParams,
  deploymentWorkflowParamsSchema,
  environmentErrorSchema,
  type RunAction,
  type WorkflowEnabledBody,
  workflowEnabledBodySchema,
} from "@repo/schemas";

import { AdminClient, EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { Route } from "#src/routes/route";

/**
 * A route that relays an action of the operator (revision 10, ADR 0028) to the API of the
 * environment that runs the workflow: the console says which. Local answers it from the browser.
 */
const RelaysAnAction = (...more: string[]) =>
  applyDecorators(
    ...["projectId", "environmentId", "applicationId", ...more].map((name) =>
      ApiParam({
        name,
        required: true,
        schema: name === "workflow" ? { type: "string" } : { type: "string", format: "uuid" },
      }),
    ),
    ApiBadRequestResponse({ description: "An id or a body that is invalid" }),
    ApiNotFoundResponse({
      description:
        "No such project, environment or API deployed in it; or a run or a workflow the app does not run",
    }),
    ApiConflictResponse({
      description:
        "Local, which the browser reads; or a run or a workflow the action does not apply to, with why",
    }),
    ApiFailedDependencyResponse({
      description:
        "The environment does not answer, refuses the key, answers otherwise, or is older than revision 10 (outdated)",
      standardSchema: environmentErrorSchema.meta({ id: "EnvironmentError" }),
    }),
  );

/**
 * The actions of the operator on the runs and the workflows of an API of an environment, relayed
 * with the key the platform keeps: cancel, pause, resume, retry, relaunch, cut and let go on
 * again. Each is sent once. Protected environments ask the console for a named confirmation, not
 * the platform: the admin API serves them everywhere (ADR 0028).
 */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter)
@Controller("projects/:projectId/environments/:environmentId/applications/:applicationId")
export class RunActionsController {
  constructor(
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(AdminClient) private readonly admin: AdminClient,
  ) {}

  /** « Annuler »: nothing is undone; a run in flight finishes its step first. */
  @Route.post("runs/:runId/cancel", {
    returns: { relayed: adminRunActedSchema, id: "RunActed", status: 200 },
  })
  @RelaysAnAction("runId")
  cancelRun(@Param({ schema: deploymentRunParamsSchema }) params: RunParams) {
    return this.act(params, "cancel");
  }

  /** « Mettre en pause »: a run in flight finishes its step first. */
  @Route.post("runs/:runId/pause", {
    returns: { relayed: adminRunActedSchema, id: "RunActed", status: 200 },
  })
  @RelaysAnAction("runId")
  pauseRun(@Param({ schema: deploymentRunParamsSchema }) params: RunParams) {
    return this.act(params, "pause");
  }

  /** « Reprendre ». */
  @Route.post("runs/:runId/resume", {
    returns: { relayed: adminRunActedSchema, id: "RunActed", status: 200 },
  })
  @RelaysAnAction("runId")
  resumeRun(@Param({ schema: deploymentRunParamsSchema }) params: RunParams) {
    return this.act(params, "resume");
  }

  /** « Réessayer »: a failed run, from its step that failed. */
  @Route.post("runs/:runId/retry", {
    returns: { relayed: adminRunActedSchema, id: "RunActed", status: 200 },
  })
  @RelaysAnAction("runId")
  retryRun(@Param({ schema: deploymentRunParamsSchema }) params: RunParams) {
    return this.act(params, "retry");
  }

  /** « Relancer avec la même entrée »: a new run, whose id it gives. */
  @Route.post("runs/:runId/relaunch", {
    returns: { relayed: adminRunRelaunchedSchema, id: "RunRelaunched" },
  })
  @RelaysAnAction("runId")
  relaunchRun(@Param({ schema: deploymentRunParamsSchema }) params: RunParams) {
    return this.call(params, (target) =>
      this.admin.act(target, `runs/${params.runId}/relaunch`, {
        schema: adminRunRelaunchedSchema,
      }),
    );
  }

  /** « Couper » and « Réactiver »: whether the workflow takes new runs. */
  @Route.put("workflows/:workflow/enabled", {
    returns: { relayed: adminWorkflowEnabledSchema, id: "WorkflowEnabled" },
  })
  @RelaysAnAction("workflow")
  setWorkflowEnabled(
    @Param({ schema: deploymentWorkflowParamsSchema }) params: DeploymentWorkflowParams,
    @Body({ schema: workflowEnabledBodySchema }) body: WorkflowEnabledBody,
  ) {
    return this.call(params, (target) =>
      this.admin.act(target, `workflows/${encodeURIComponent(params.workflow)}/enabled`, {
        method: "PUT",
        body,
        schema: adminWorkflowEnabledSchema,
      }),
    );
  }

  private act(params: RunParams, action: RunAction) {
    return this.call(params, (target) =>
      this.admin.act(target, `runs/${params.runId}/${action}`, { schema: adminRunActedSchema }),
    );
  }

  private call<T>(params: DeploymentParams, call: (target: AdminTarget) => Promise<T>) {
    const { applicationId, ...environment } = params;
    return this.health.application(environment, applicationId, call);
  }
}

type RunParams = DeploymentRunParams;
