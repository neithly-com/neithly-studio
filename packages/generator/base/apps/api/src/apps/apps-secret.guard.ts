import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

import {
  applyDecorators,
  type CanActivate,
  Inject,
  Injectable,
  type ExecutionContext,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";

import { APPS_SECRET_HEADER } from "#src/apps/apps";
import { type ApiEnv, ENV } from "#src/env";

/** Secrets are compared by their digests: in a time that tells nothing of them, whatever their length. */
const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * A route the other applications of the project call: it answers whoever
 * gives APPS_SECRET, the secret the applications of an environment share, in `x-apps-secret`. Without
 * the variable, every call is refused: no secret means no application may call.
 */
@Injectable()
export class AppsSecretGuard implements CanActivate {
  /** The digest of APPS_SECRET, made once; none when it is not set. */
  private readonly secret: Buffer | undefined;

  constructor(@Inject(ENV) env: ApiEnv) {
    this.secret = env.APPS_SECRET === undefined ? undefined : digest(env.APPS_SECRET);
  }

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<IncomingMessage>();
    const given = request.headers[APPS_SECRET_HEADER];
    // Compared whatever was given, so that a refusal takes the same time: the secret is never said.
    const matches =
      this.secret !== undefined &&
      typeof given === "string" &&
      timingSafeEqual(digest(given), this.secret);
    if (!matches) {
      throw new UnauthorizedException(
        this.secret === undefined
          ? "This route is for the applications of the project, and APPS_SECRET is not set"
          : "This route is for the applications of the project: the secret they share is expected",
      );
    }
    return true;
  }
}

/** On a controller or a route: only the applications of the project call it, with their secret. */
export const ForApps = () => applyDecorators(UseGuards(AppsSecretGuard));
