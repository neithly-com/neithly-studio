// piece:engine
import { once } from "node:events";

// end piece:engine
import { Controller, Get, type INestApplication } from "@nestjs/common";
// piece:engine
import type { Redis } from "ioredis";
// end piece:engine
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startApp } from "#src/testing";
// piece:engine
import { VALKEY } from "#src/valkey";
// end piece:engine

/** A route with a parameter written before a literal one, as workflows sorted by id can be. */
@Controller("probe")
class RouteProbeController {
  @Get(":id")
  probeById() {
    return { route: "by id" };
  }

  @Get("latest")
  probeLatest() {
    return { route: "latest" };
  }
}

let app: INestApplication;

beforeAll(async () => {
  app = await startApp({ controllers: [RouteProbeController] });
  // piece:engine
  // As a deployment waits for /health, which counts a connection still being made as down.
  const valkey = app.get<Redis>(VALKEY);
  if (valkey.status !== "ready") {
    await once(valkey, "ready");
  }
  // end piece:engine
});

afterAll(async () => {
  await app?.close();
});

describe("API", () => {
  it("reports its dependencies as up", async () => {
    await request(app.getHttpServer()).get("/health").expect(200);
  });

  it("answers a literal route before a route with a parameter, whatever their order", async () => {
    const { body } = await request(app.getHttpServer()).get("/probe/latest").expect(200);

    expect(body).toEqual({ route: "latest" });
  });

  it("rejects cross-site writes", async () => {
    await request(app.getHttpServer())
      .post("/health")
      .set("Sec-Fetch-Site", "cross-site")
      .expect(403);
  });
});
