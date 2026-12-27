import type { SyntaxNode } from "@lezer/common";

import { argumentsOf, children, type Source } from "./syntax";
import type { RouteDoc } from "./types";

/** The status a response decorator of `@nestjs/swagger` stands for, when its name says it. */
export const STATUS_OF: Record<string, number> = {
  ApiOkResponse: 200,
  ApiCreatedResponse: 201,
  ApiAcceptedResponse: 202,
  ApiNoContentResponse: 204,
  ApiBadRequestResponse: 400,
  ApiUnauthorizedResponse: 401,
  ApiForbiddenResponse: 403,
  ApiNotFoundResponse: 404,
  ApiConflictResponse: 409,
  ApiUnprocessableEntityResponse: 422,
  ApiTooManyRequestsResponse: 429,
};

/** A value written as a literal (text, number, boolean, null, object, array), or nothing. */
function jsonOf(node: SyntaxNode | null | undefined, source: Source): unknown {
  if (!node) return undefined;
  if (node.name === "null") return null;
  if (node.name === "ObjectExpression") {
    const result: Record<string, unknown> = {};
    for (const [key, value] of source.properties(node)) {
      const read = jsonOf(value, source);
      if (read === undefined) return undefined;
      result[key] = read;
    }
    return result;
  }
  if (node.name === "ArrayExpression") {
    const items = children(node).map((item) => jsonOf(item, source));
    return items.includes(undefined) ? undefined : items;
  }
  return source.literal(node);
}

/**
 * What the method of a route says of itself for the OpenAPI document (`@ApiOperation`,
 * `@ApiQuery`, `@ApiParam`, `@ApiResponse` and its short forms), as far as it is written as
 * literals; what is written as code is left out. Nothing when the method says none.
 */
export function routeDocOf(member: SyntaxNode, source: Source): RouteDoc | undefined {
  const doc: RouteDoc = { inputs: [], responses: [] };
  for (const decorator of member.getChildren("Decorator")) {
    const call = decorator.getChild("CallExpression");
    const callee = call?.firstChild;
    if (!call || callee?.name !== "VariableName") continue;
    const name = source.of(callee);
    const options = source.properties(argumentsOf(call)[0]);
    const text = (key: string) => source.string(options.get(key));
    if (name === "ApiOperation") {
      const summary = text("summary");
      const description = text("description");
      if (summary !== undefined) doc.summary = summary;
      if (description !== undefined) doc.description = description;
    } else if (name === "ApiQuery" || name === "ApiParam") {
      const input = text("name");
      if (input === undefined) continue;
      const description = text("description");
      const required = source.literal(options.get("required"));
      doc.inputs.push({
        name: input,
        in: name === "ApiQuery" ? "query" : "path",
        ...(description === undefined ? {} : { description }),
        ...(typeof required === "boolean" ? { required } : {}),
      });
    } else if (name === "ApiResponse" || name in STATUS_OF) {
      const status =
        name === "ApiResponse" ? source.literal(options.get("status")) : STATUS_OF[name];
      if (typeof status !== "number") continue;
      const description = text("description");
      const schema = source.properties(options.get("schema"));
      const example = jsonOf(options.get("example") ?? schema.get("example"), source);
      doc.responses.push({
        status,
        ...(description === undefined ? {} : { description }),
        ...(example === undefined ? {} : { example }),
      });
    }
  }
  const said =
    doc.summary !== undefined ||
    doc.description !== undefined ||
    doc.inputs.length > 0 ||
    doc.responses.length > 0;
  return said ? doc : undefined;
}
