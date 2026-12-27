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

/**
 * Every "not found" with a fixed sentence, said once: its code (`errors:refusal.<problem>`) and its
 * English message. The ones that carry values (`no_such_extension`, `no_such_version`) stay with
 * `refuse.notFound`.
 */
export const MISSING = {
  apiDeployed: ["no_api_deployed", "No API of this id is deployed in this environment"],
  apiKey: ["no_such_api_key", "No such API key"],
  application: ["no_such_application", "No such application in this project"],
  avatar: ["no_such_avatar", "No image"],
  confirmation: ["no_such_confirmation", "No such request, or it was asked too long ago"],
  devEnvironment: ["no_dev_environment", "This project has no Dev environment"],
  environment: ["no_such_environment", "No such environment in this project"],
  image: ["no_such_image", "The project has no such image"],
  invitation: ["no_such_invitation", "No such invitation"],
  invitationInvalid: ["invitation_invalid", "This invitation is no longer valid"],
  keyKept: ["no_key_kept", "No key is kept for this API"],
  notDeployedByTool: ["not_deployed_by_tool", "The tool does not deploy this environment"],
  passkey: ["no_such_passkey", "No such passkey"],
  person: ["no_such_person", "No such person"],
  project: ["no_such_project", "No such project"],
  resetInvalid: ["reset_invalid", "This link is no longer valid"],
  session: ["no_such_session", "No such session"],
  simulation: [
    "no_simulation",
    "No official extension of this name simulates here: its screen must be signed and hold a simulation",
  ],
  view: ["no_such_view", "No such view in this project"],
} as const;

export type Missing = keyof typeof MISSING;

/** The refusal of a thing that is not there: `throw missing("project")`. */
export function missing(what: Missing) {
  const [problem, message] = MISSING[what];
  return refuse.notFound(problem, message);
}

/** What a query found: the first row of a list, or the value itself; a refusal when there is none. */
export function found<T>(rows: readonly T[], what: Missing): T;
export function found<T>(value: T | null | undefined, what: Missing): T;
export function found(source: unknown, what: Missing): unknown {
  const value = Array.isArray(source) ? source[0] : source;
  if (value === undefined || value === null) throw missing(what);
  return value;
}
