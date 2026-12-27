import { applyDecorators } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiParam,
  ApiServiceUnavailableResponse,
} from "@nestjs/swagger";
import { repositoryErrorSchema } from "@repo/schemas";

/** The answer of a refusal on the drafts, in the OpenAPI document. */
export const error = repositoryErrorSchema;

/** A route on the drafts of a project: what the executor may answer too. */
export const OnTheDrafts = () =>
  applyDecorators(
    ApiParam({ name: "projectId", required: true, schema: { type: "string", format: "uuid" } }),
    ApiBadRequestResponse({
      description: "A body or a query that is invalid",
      standardSchema: error,
    }),
    ApiNotFoundResponse({
      description: "No such project, repository, branch or draft",
      standardSchema: error,
    }),
    ApiServiceUnavailableResponse({
      description: "The executor does not answer",
      standardSchema: error,
    }),
  );
