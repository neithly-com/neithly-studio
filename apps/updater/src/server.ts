import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import type { Status } from "#src/update";

export interface Updating {
  /** Runs one update; resolves when it is over. The server never starts two. */
  run(report: (status: Partial<Status>) => void): Promise<Partial<Status>>;
}

const digest = (text: string) => createHash("sha256").update(text).digest();

function send(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

/**
 * What the API of the tool calls (ADR 0046): `GET /status`, and `POST /update`, which starts an
 * update and answers at once. Both want the secret of the updater as a bearer token; the API
 * decides who may ask, and says so (an Admin).
 */
export function updaterServer(secret: string, updating: Updating, now = () => new Date()): Server {
  let status: Status = { state: "idle" };

  const authorized = (request: IncomingMessage) => {
    const given = /^Bearer (.+)$/.exec(request.headers.authorization ?? "")?.[1];
    return given !== undefined && timingSafeEqual(digest(given), digest(secret));
  };

  return createServer((request, response) => {
    if (!authorized(request)) {
      send(response, 401, { error: "unauthorized" });
      return;
    }
    if (request.method === "GET" && request.url === "/status") {
      send(response, 200, status);
      return;
    }
    if (request.method === "POST" && request.url === "/update") {
      if (status.state === "running") {
        send(response, 409, { error: "already_running" });
        return;
      }
      status = { state: "running", startedAt: now().toISOString() };
      void updating
        .run((step) => {
          status = { ...status, ...step };
        })
        .then(
          (result) => {
            status = { ...status, ...result, state: "finished", finishedAt: now().toISOString() };
          },
          (error: unknown) => {
            status = {
              ...status,
              state: "finished",
              outcome: "failed",
              reason: "unexpected",
              detail: error instanceof Error ? error.message : String(error),
              finishedAt: now().toISOString(),
            };
          },
        );
      send(response, 202, status);
      return;
    }
    send(response, 404, { error: "not_found" });
  });
}
