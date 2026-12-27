import { ConflictException } from "@nestjs/common";
import { saidOf } from "@repo/extensions/messages";

/** Why a module cannot be added: the API says it as `problem`, with the list of reasons. */
export class ExtensionNotAdded extends ConflictException {
  constructor(message: string, problems: string[]) {
    super({
      statusCode: 409,
      problem: "extension_not_added",
      message,
      problems,
      said: saidOf([message, ...problems]),
    });
  }
}

/** Why a module cannot be removed: the API says it as `problem`, with the list of reasons. */
export class ExtensionNotRemoved extends ConflictException {
  constructor(message: string, problems: string[]) {
    super({
      statusCode: 409,
      problem: "extension_not_removed",
      message,
      problems,
      said: saidOf([message, ...problems]),
    });
  }
}

/** Why routes of a module cannot be overridden so. */
export class RoutesNotChanged extends ConflictException {
  constructor(message: string, problems: string[]) {
    super({
      statusCode: 409,
      problem: "routes_not_changed",
      message,
      problems,
      said: saidOf(problems),
    });
  }
}

/** Why the services of a branch cannot be chosen so. */
export class ServicesNotChanged extends ConflictException {
  constructor(message: string, problems: string[]) {
    super({
      statusCode: 409,
      problem: "services_not_changed",
      message,
      problems,
      said: saidOf(problems),
    });
  }
}
