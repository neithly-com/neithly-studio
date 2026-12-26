import {
  applyDecorators,
  createParamDecorator,
  Delete,
  type ExecutionContext,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
  SerializeOptions,
} from "@nestjs/common";
import { ApiNoContentResponse, ApiResponse } from "@nestjs/swagger";
import type { Account } from "@repo/schemas";
import type { z } from "zod";

import {
  AdminOnly,
  AdminRole,
  ForReaders,
  NoKeys,
  Open,
  type SignedInRequest,
  signedInAccount,
} from "#src/accounts/signed-in.guard";
import { refuse } from "#src/refusals";

/**
 * Who may call a route (ADR 0039, ADR 0088). `developer` is the default of a route that writes; the
 * others lift or lower it: `open` asks no session, `reader` lets a reader through a route that
 * writes, `admin-role` asks the role of an admin of an API key too, `admin` the admins alone.
 */
export type RouteAccess = "open" | "reader" | "developer" | "admin-role" | "admin";

/** What a route answers: a body its schema reads, or nothing (204). */
export type RouteReturns =
  | {
      schema: z.ZodType;
      /** The name of the schema in the OpenAPI document, when it is given one. */
      id?: string;
      /** 200 by default, 201 for a route that makes something. */
      status?: 200 | 201 | 202;
    }
  | { none: string };

export interface RouteOptions {
  access?: RouteAccess;
  /** Not for an API key: a leaked key must not take its account over (ADR 0061). */
  noKeys?: boolean;
  returns: RouteReturns;
  /** The refusals the route can answer, by status, as OpenAPI says them. */
  errors?: Record<number, string>;
}

function accessOf(access: RouteAccess | undefined) {
  switch (access) {
    case "open":
      return Open();
    case "reader":
      return ForReaders();
    case "admin-role":
      return AdminRole();
    case "admin":
      return AdminOnly();
    default:
      return undefined;
  }
}

/** The status, the shape and the OpenAPI of the answer of a route. */
function answerOf(returns: RouteReturns, defaultStatus: 200 | 201) {
  if ("none" in returns) {
    return [HttpCode(204), ApiNoContentResponse({ description: returns.none })];
  }
  const status = returns.status ?? defaultStatus;
  const schema = returns.id ? returns.schema.meta({ id: returns.id }) : returns.schema;
  return [
    SerializeOptions({ schema }),
    ...(status === defaultStatus ? [] : [HttpCode(status)]),
    ApiResponse({ status, standardSchema: schema }),
  ];
}

/**
 * Builds `@Route.get(path, options)` and its siblings: the one decorator of a route. It says the
 * method and the path, who may call it, what it answers (checked against the schema and written
 * in the OpenAPI document) and which refusals it can give, in one place instead of five.
 */
function method(verb: typeof Get, defaultStatus: 200 | 201) {
  return (path: string | undefined, options: RouteOptions) =>
    applyDecorators(
      ...[
        verb(path),
        accessOf(options.access),
        options.noKeys ? NoKeys() : undefined,
        ...answerOf(options.returns, defaultStatus),
        ...Object.entries(options.errors ?? {}).map(([status, description]) =>
          ApiResponse({ status: Number(status), description }),
        ),
      ].filter((decorator) => decorator !== undefined),
    );
}

export const Route = {
  get: method(Get, 200),
  post: method(Post, 201),
  put: method(Put, 200),
  patch: method(Patch, 200),
  delete: method(Delete, 200),
};

/**
 * The account the request is signed in with. A route that does not let a key through says so in
 * its options (`noKeys`); `refuseKey` is for the one that answers a code of its own.
 */
export const Owner = createParamDecorator(
  (
    options: { refuseKey?: { code: string; message: string } } | undefined,
    context: ExecutionContext,
  ): Account => {
    const request = context.switchToHttp().getRequest<SignedInRequest>();
    const account = signedInAccount(request);
    if (request.viaKey && options?.refuseKey) {
      throw refuse.forbidden(options.refuseKey.code, options.refuseKey.message);
    }
    return account;
  },
);
