import type { INestApplication } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AppModule } from "#src/app.module";
import { configureApp } from "#src/app.setup";
import { PackagesService } from "#src/packages/packages.service";
import { RegistryUnavailable } from "#src/packages/registry";
import { NotFound } from "#src/repository";

let app: INestApplication;
const SECRET = "a".repeat(64);
const signed = { Authorization: `Bearer ${SECRET}` };
const service = { search: vi.fn(), details: vi.fn(), popular: vi.fn() };

beforeAll(async () => {
  vi.stubEnv("EXECUTOR_SECRET", SECRET);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PackagesService)
    .useValue(service)
    .compile();
  app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true }));
  await app.init();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await app?.close();
});

describe("GET /v1/packages (docs/test-plan: npm packages, invalid input, dependency down, security)", () => {
  it("answers the search of the registry", async () => {
    service.search.mockResolvedValueOnce([{ name: "necord", version: "7.1.2" }]);
    const { body } = await request(app.getHttpServer())
      .get("/v1/packages/search?text=necord")
      .set(signed)
      .expect(200);
    expect(body).toEqual([{ name: "necord", version: "7.1.2" }]);
    expect(service.search).toHaveBeenCalledWith("necord");
  });

  it("answers the popular packages of the frameworks, and only names it lists", async () => {
    service.popular.mockResolvedValueOnce([{ name: "react", version: "19.0.0" }]);
    const { body } = await request(app.getHttpServer())
      .get("/v1/packages/popular?frameworks=nestjs,react")
      .set(signed)
      .expect(200);
    expect(body).toEqual([{ name: "react", version: "19.0.0" }]);
    expect(service.popular).toHaveBeenCalledWith(["nestjs", "react"]);
    // What goes to npm is a framework of the list: a project name or anything else is refused.
    await request(app.getHttpServer())
      .get("/v1/packages/popular?frameworks=my-secret-project")
      .set(signed)
      .expect(400);
    await request(app.getHttpServer())
      .get("/v1/packages/popular?frameworks=")
      .set(signed)
      .expect(400);
  });

  it("refuses an empty search", async () => {
    await request(app.getHttpServer()).get("/v1/packages/search?text=").set(signed).expect(400);
  });

  it("refuses a request without the secret", async () => {
    await request(app.getHttpServer()).get("/v1/packages/search?text=necord").expect(401);
  });

  it("answers 404 for a package that does not exist and 502 when npm is down", async () => {
    service.details.mockRejectedValueOnce(
      new NotFound("This package does not exist", "no_package"),
    );
    const missing = await request(app.getHttpServer())
      .get("/v1/packages/details?name=nope")
      .set(signed)
      .expect(404);
    expect(missing.body.code).toBe("no_package");
    service.details.mockRejectedValueOnce(new RegistryUnavailable("down"));
    const down = await request(app.getHttpServer())
      .get("/v1/packages/details?name=necord")
      .set(signed)
      .expect(502);
    expect(down.body.code).toBe("registry_unavailable");
  });
});
