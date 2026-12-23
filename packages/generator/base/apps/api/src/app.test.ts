// piece:engine
import { once } from "node:events";

// end piece:engine
import { Controller, Get, type INestApplication, SerializeOptions } from "@nestjs/common";
import { ApiOkResponse } from "@nestjs/swagger";
// piece:engine
import type { Redis } from "ioredis";
// end piece:engine
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { createOpenApiDocument } from "#src/app.setup";
import { startApp } from "#src/testing";
// piece:engine
import { VALKEY } from "#src/valkey";
// end piece:engine

const declared = z.object({ id: z.string() }).meta({ id: "ProbeDeclared" });

/** A route with a parameter written before a literal one, as workflows sorted by id can be. */
@Controller("probe")
class RouteProbeController {
  @Get(":id")
  probeById() {
    return { route: "by id" };
  }

  @Get("declared/one")
  @SerializeOptions({ schema: declared })
  @ApiOkResponse({ standardSchema: declared })
  probeDeclared() {
    return { id: "a", secret: "not declared" };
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

  // What the guide asks of a route written by hand (« Who can call a route »).
  it("describes the answer a route written by hand declares, and answers only that", async () => {
    const { paths, components } = createOpenApiDocument(app);

    expect(paths["/probe/declared/one"]?.get?.responses["200"]).toMatchObject({
      content: {
        "application/json": { schema: { $ref: "#/components/schemas/ProbeDeclared" } },
      },
    });
    expect(components?.schemas?.["ProbeDeclared"]).toMatchObject({ required: ["id"] });
    const { body } = await request(app.getHttpServer()).get("/probe/declared/one").expect(200);
    expect(body).toEqual({ id: "a" });
  });

  it("rejects cross-site writes", async () => {
    await request(app.getHttpServer())
      .post("/health")
      .set("Sec-Fetch-Site", "cross-site")
      .expect(403);
  });
});
