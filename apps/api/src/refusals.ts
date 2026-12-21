import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";

/** What a refusal gives besides its English message: a code, and the values the sentence holds. */
export type RefusalValues = Record<string, string | number>;

function body(statusCode: number, problem: string, message: string, values?: RefusalValues) {
  return { statusCode, problem, message, ...(values ? { values } : {}) };
}

/**
 * The refusals of the API. Each carries a `problem` code and its `values`, which the console says
 * in its own language (`errors:refusal.<problem>`, English and French); `message` is the English
 * sentence for the other callers (the MCP server, `curl`) and the logs. A message alone would
 * reach the French console in English: never throw a bare `...Exception("...")`.
 */
export const refuse = {
  badRequest: (problem: string, message: string, values?: RefusalValues) =>
    new BadRequestException(body(400, problem, message, values)),
  unauthorized: (problem: string, message: string, values?: RefusalValues) =>
    new UnauthorizedException(body(401, problem, message, values)),
  forbidden: (problem: string, message: string, values?: RefusalValues) =>
    new ForbiddenException(body(403, problem, message, values)),
  notFound: (problem: string, message: string, values?: RefusalValues) =>
    new NotFoundException(body(404, problem, message, values)),
  conflict: (problem: string, message: string, values?: RefusalValues) =>
    new ConflictException(body(409, problem, message, values)),
  tooMany: (problem: string, message: string, values?: RefusalValues) =>
    new HttpException(body(429, problem, message, values), 429),
  unavailable: (problem: string, message: string, values?: RefusalValues) =>
    new ServiceUnavailableException(body(503, problem, message, values)),
};
