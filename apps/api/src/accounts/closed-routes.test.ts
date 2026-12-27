import type { INestApplication } from "@nestjs/common";
import { type Db, accountsTable } from "@repo/db";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DB } from "#src/database";
import { startApp } from "#src/testing";

/**
 * Before the first account, every route of the API but these refuses (ADR 0088). The list is
 * written by hand on purpose: a route that opens by oversight (an `@Open()` where it does not
 * belong, a guard that lets one by) is not in it, so this test fails and says which one.
 */
const OPEN_BEFORE_THE_FIRST_ACCOUNT = [
  "GET /health",
  "GET /session",
  "POST /session/first-account",
  "POST /session",
  "DELETE /session",
  "GET /session/password-resets/:token",
  "POST /session/password-resets",
  "GET /session/invitations/:token",
  "POST /session/invitations",
  "GET /session/passkeys",
  "POST /session/passkeys/options",
  "POST /session/passkeys",
  "GET /session/github",
  "GET /session/github/start",
  "GET /session/github/callback",
];

let app: INestApplication;
let db: Db;

beforeAll(async () => {
  app = await startApp({ sessions: "real" });
  db = app.get<Db>(DB);
  await db.delete(accountsTable);
});

afterAll(async () => {
  await app?.close();
});

/** Every route Express holds, with its parameters as Nest names them. */
function routesOf(instance: {
  router?: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
}) {
  const found = new Set<string>();
  for (const layer of instance.router?.stack ?? []) {
    // Nest's own middleware, which it mounts on `{/*splat}` under every method, is not a route.
    if (!layer.route || layer.route.path === "{/*splat}") continue;
    for (const method of Object.keys(layer.route.methods)) {
      found.add(`${method.toUpperCase()} ${layer.route.path}`);
    }
  }
  return [...found].sort();
}

describe("before the first account", () => {
  it("closes every route that is not written in the list of the open ones", async () => {
    const routes = routesOf(app.getHttpAdapter().getInstance());
    // Guards the guard: a read of the routes that finds none would pass for ever.
    expect(routes.length).toBeGreaterThan(50);
    const answered: string[] = [];
    for (const route of routes) {
      const [method, path] = route.split(" ") as [string, string];
      const url = path.replace(/:[A-Za-z]+/g, "00000000-0000-7000-8000-000000000009");
      const verb = method.toLowerCase() as "get";
      const response = await request(app.getHttpServer())[verb](url).send({});
      const closed = response.status === 401 && response.body.problem === "sign_in_first";
      if (!closed) answered.push(route);
    }
    expect(answered.sort()).toEqual([...OPEN_BEFORE_THE_FIRST_ACCOUNT].sort());
  });

  it("makes no project, and lists none", async () => {
    await request(app.getHttpServer()).post("/projects").send({ name: "First" }).expect(401);
    await request(app.getHttpServer()).get("/projects").expect(401);
    await request(app.getHttpServer()).get("/tool/disk").expect(401);
  });
});
