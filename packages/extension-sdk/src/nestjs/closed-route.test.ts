import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { defineProvider, defineRoute } from "../index";
import { openApiPathsOf } from "../route/openapi";
import { ExtensionsModule, type InstalledExtension } from "./index";

// A route of an extension the project closed, from Routes: it answers nobody.

const handle = vi.fn(() => ({ status: 200, body: { said: "hello" } }));
const hello = defineRoute({ method: "GET", path: "/hello", access: "public", handle });
const other = defineRoute({ method: "GET", path: "/other", access: "public", handle });
const admin = defineProvider({
  kind: "auth",
  name: "all",
  authenticate: () => ({ id: "1", roles: ["admin"] }),
});
const demo: InstalledExtension = {
  slug: "demo",
  settings: {},
  routes: [hello, other],
  providers: [admin],
  overrides: { "GET /hello": { path: "/moved", access: "closed" } },
};

let app: INestApplication;
beforeEach(async () => {
  handle.mockClear();
  const module = await Test.createTestingModule({
    imports: [ExtensionsModule.forRoot([demo])],
  }).compile();
  app = module.createNestApplication();
  await app.init();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

describe("a route the project closed", () => {
  it("answers nobody, neither the key nor someone signed in, and its handler does not run", async () => {
    vi.stubEnv("API_KEY", "the-key");
    const answer = await request(app.getHttpServer())
      .get("/moved")
      .set("x-api-key", "the-key")
      .set("authorization", "Bearer 1");
    expect(answer.status).toBe(403);
    expect(answer.body).toMatchObject({ code: "route_closed" });
    expect(handle).not.toHaveBeenCalled();
  });

  it("leaves the other routes as they are", async () => {
    await request(app.getHttpServer()).get("/other").expect(200, { said: "hello" });
  });

  it("is left out of the OpenAPI document", () => {
    expect(Object.keys(openApiPathsOf([demo]))).toEqual(["/other"]);
  });
});
