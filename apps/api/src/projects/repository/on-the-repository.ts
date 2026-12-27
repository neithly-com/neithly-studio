import { applyDecorators } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiFailedDependencyResponse,
  ApiNotFoundResponse,
  ApiParam,
  ApiServiceUnavailableResponse,
} from "@nestjs/swagger";
import { repositoryErrorSchema } from "@repo/schemas";

/** The answer of a refusal on the repository, in the OpenAPI document. */
export const error = repositoryErrorSchema.meta({ id: "RepositoryError" });

/** A route on the repository of a project: what the executor or the remote may answer. */
export const OnTheRepository = () =>
  applyDecorators(
    ApiParam({ name: "projectId", required: true, schema: { type: "string", format: "uuid" } }),
    ApiBadRequestResponse({
      description: "A body or a query that is invalid",
      standardSchema: error,
    }),
    ApiNotFoundResponse({
      description: "No such project, or it has no repository yet, or no such branch or file",
      standardSchema: error,
    }),
    ApiFailedDependencyResponse({
      description: "The remote repository refused the token, or could not be reached",
      standardSchema: error,
    }),
    ApiServiceUnavailableResponse({
      description: "The executor does not answer, or refuses the platform",
      standardSchema: error,
    }),
  );
