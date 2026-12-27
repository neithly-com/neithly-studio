import { applyDecorators } from "@nestjs/common";
import { ApiBadRequestResponse, ApiNotFoundResponse, ApiParam } from "@nestjs/swagger";

/** The OpenAPI parameters of ids in the address of a route: uuids, all required. */
export const ids = (...names: string[]) =>
  names.map((name) =>
    ApiParam({ name, required: true, schema: { type: "string", format: "uuid" } }),
  );

export const invalid = ApiBadRequestResponse({
  description: "An id, a query or a body that is invalid",
});

/** A route on a project or one of its environments: 404 when it is not there. */
export const OnAProject = (description: string, ...names: string[]) =>
  applyDecorators(...ids(...names), invalid, ApiNotFoundResponse({ description }));
