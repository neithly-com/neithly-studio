import { applyDecorators } from "@nestjs/common";
import { ApiConflictResponse, ApiFailedDependencyResponse } from "@nestjs/swagger";
import { environmentErrorSchema } from "@repo/schemas";

import { OnAProject } from "#src/projects/on-a-project";

/** Local (ADR 0020): the browser reads it on the machine of its developer, never the platform. */
export const readByBrowser = ApiConflictResponse({
  description: "The environment is read by the browser (Local): the platform never calls it",
});

/**
 * What a route that relays the admin API of an environment can answer besides its body: 400, 404
 * (`more` names the other ids in its address), 409 for Local and 424 when the environment fails.
 */
export const OnAnEnvironment = (...more: string[]) =>
  applyDecorators(
    readByBrowser,
    OnAProject(
      "No such project or environment, or no such run or step in it",
      "projectId",
      "environmentId",
      ...more,
    ),
    ApiFailedDependencyResponse({
      description: "The environment does not answer, refuses the key, or answers otherwise",
      standardSchema: environmentErrorSchema.meta({ id: "EnvironmentError" }),
    }),
  );
