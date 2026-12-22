import { AsyncLocalStorage } from "node:async_hooks";

import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type INestApplication,
  type NestInterceptor,
} from "@nestjs/common";
import type { Engine } from "@repo/workflow";
import { Observable } from "rxjs";

import { ENGINE, WORKFLOW_CATALOG, type WorkflowCatalog } from "#src/workflows/workflows.module";

/** What is read of the request and its answer: Express, as the app sees it. */
interface Req {
  method: string;
  route?: { path?: unknown };
  /** Set once a workflow of the request starts: its end is counted by the engine. */
  workflowStarted?: boolean;
}
interface Res {
  statusCode: number;
  json(body: unknown): unknown;
  once(event: "finish", listener: () => void): unknown;
}

const current = new AsyncLocalStorage<Req>();

/** Keeps the request for `Workflows.run`: entered as the idempotency key is, after the body. */
@Injectable()
export class StartedWorkflowInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const request = context.switchToHttp().getRequest<Req>();
    return new Observable((subscriber) =>
      current.run(request, () => next.handle().subscribe(subscriber)),
    );
  }
}

/** What marks the request being served as one whose workflow started. */
export function markStarted() {
  const request = current.getStore();
  return () => {
    if (request) request.workflowStarted = true;
  };
}

/** What the answer says of its refusal: the `message` of an HttpException of Nest. */
function messageOf(body: unknown, status: number) {
  const { message } = (body ?? {}) as { message?: unknown };
  if (typeof message === "string" && message !== "") return message;
  if (Array.isArray(message)) return message.join(", ");
  return `Answered ${status}`;
}

/**
 * An Express middleware that counts, for the workflow of its route, a call answered with an error
 * before the workflow started: a key missing (a guard), a body its schema refuses (a pipe), no
 * turn. Read from the answer, so that it sees every way of refusing, whatever filter answers it.
 */
export function countStoppedCalls(app: INestApplication) {
  return (request: Req, response: Res, next: () => void) => {
    let answered: unknown;
    const json = response.json.bind(response);
    response.json = (body) => {
      answered = body;
      return json(body);
    };
    response.once("finish", () => {
      const { statusCode } = response;
      if (statusCode < 400 || request.workflowStarted) return;
      const { descriptions } = app.get<WorkflowCatalog>(WORKFLOW_CATALOG);
      for (const [{ slug }, { route }] of descriptions) {
        if (route?.method === request.method && route.path === request.route?.path) {
          // Never throws: a count that cannot be written is logged by the engine.
          void app
            .get<Engine>(ENGINE)
            .countStopped(slug, statusCode, messageOf(answered, statusCode));
          return;
        }
      }
    });
    next();
  };
}
