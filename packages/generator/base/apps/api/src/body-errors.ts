import type { IncomingMessage } from "node:http";

import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
  HttpException,
  Injectable,
  type INestApplication,
  type NestInterceptor,
} from "@nestjs/common";

/** The request a body parser refused: what it said, kept for after the guards. */
interface Refused extends IncomingMessage {
  bodyError?: { message: string; status?: number };
}

/**
 * A body that cannot be read (broken JSON, too large) was refused before the guards ran: a caller
 * with no key was told its body was wrong, and learned that the route exists (G51). The parsers
 * of the app, which Nest would add at its start, are added here with a callback that keeps the
 * refusal on the request and goes on; the interceptor below says it once the guards have let the
 * caller through. A route with no guard answers as it did, with the same status.
 *
 * Nest skips a parser whose name is already in its stack, and `express.json()` is named
 * `jsonParser`: the wrapper takes the name, so there is only one. `useBodyParser` is the only
 * way to get the express parsers without depending on express itself.
 */
export function deferBodyErrors(app: INestApplication) {
  const adapter = app.getHttpAdapter();
  const use = adapter.use.bind(adapter) as (middleware: unknown) => void;
  const defer = (parser: (...args: unknown[]) => void) => {
    const wrapped = (request: Refused, response: unknown, next: () => void) =>
      parser(request, response, (error?: { message: string; status?: number }) => {
        if (error) request.bodyError = { message: error.message, status: error.status };
        next();
      });
    Object.defineProperty(wrapped, "name", { value: parser.name });
    return wrapped;
  };
  adapter.use = ((parser: (...args: unknown[]) => void) =>
    use(defer(parser))) as typeof adapter.use;
  try {
    const express = app as unknown as {
      useBodyParser(type: "json" | "urlencoded", options?: object): unknown;
    };
    express.useBodyParser("json");
    express.useBodyParser("urlencoded", { extended: true });
  } finally {
    adapter.use = use as typeof adapter.use;
  }
}

/** Says the refusal of a body parser, after the guards: before the pipes read the body. */
@Injectable()
export class BodyErrorInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const { bodyError } = context.switchToHttp().getRequest<Refused>();
    if (bodyError) {
      throw bodyError.status === undefined || bodyError.status === 400
        ? new BadRequestException(bodyError.message)
        : new HttpException(bodyError.message, bodyError.status);
    }
    return next.handle();
  }
}
