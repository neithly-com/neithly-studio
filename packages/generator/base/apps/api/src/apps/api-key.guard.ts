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
import { ApiSecurity } from "@nestjs/swagger";

import { type ApiEnv, ENV } from "#src/env";

/** The header that carries API_KEY: never logged, as no header is (`@repo/logger`). */
export const API_KEY_HEADER = "x-api-key";

/** The name of this scheme in the OpenAPI, which says which routes need the key. */
export const API_KEY_SCHEME = "api-key";

/** Keys are compared by their digests: in a time that tells nothing of them, whatever their length. */
const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * A route that is not public: it answers whoever gives API_KEY in `x-api-key`. Without the
 * variable, every call is refused: no key means nobody may call. It is the key of the app for its
 * callers, not the admin key (`ADMIN_API_KEY`), which only the tool uses.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  /** The digest of API_KEY, made once; none when it is not set. */
  private readonly key: Buffer | undefined;

  constructor(@Inject(ENV) env: ApiEnv) {
    this.key = env.API_KEY === undefined ? undefined : digest(env.API_KEY);
  }

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<IncomingMessage>();
    const given = request.headers[API_KEY_HEADER];
    // Compared whatever was given, so that a refusal takes the same time: the key is never said.
    const matches =
      this.key !== undefined &&
      typeof given === "string" &&
      timingSafeEqual(digest(given), this.key);
    if (!matches) {
      throw new UnauthorizedException(
        this.key === undefined
          ? "This route needs a key, and API_KEY is not set"
          : "This route needs the key of the API in x-api-key",
      );
    }
    return true;
  }
}

/** On a route: only a caller with the key of the API gets an answer. A route without it is public. */
export const ForKey = () => applyDecorators(UseGuards(ApiKeyGuard), ApiSecurity(API_KEY_SCHEME));
