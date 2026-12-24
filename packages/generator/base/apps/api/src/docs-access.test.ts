// Who reads /swagger, /swagger-json and /swagger-yaml: anyone in development, the admin key alone in
// production, anyone again when API_DOCS opens it. The platform reads the routes of an
// environment there, with its key in the header, never in the address.
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";

import { ADMIN_TEST_KEY, startApp } from "#src/testing";

describe("the documentation of the API", () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  const served = async (env: Record<string, string>) => {
    app = await startApp({ env: { ADMIN_API_KEY: ADMIN_TEST_KEY, ...env }, docs: true });
    return request(app.getHttpServer());
  };

  it("answers anyone in development", async () => {
    const http = await served({ NODE_ENV: "development" });
    await http.get("/swagger-json").expect(200);
    await http.get("/swagger-yaml").expect(200);
    await http.get("/swagger").expect(200);
  });

  it("answers the admin key alone in production, and says no more than a path that is not there", async () => {
    const http = await served({ NODE_ENV: "production" });
    for (const path of [
      "/swagger",
      "/swagger/",
      "/swagger-json",
      "/swagger-yaml",
      "/swagger-json?x=1",
    ]) {
      const { body } = await http.get(path).expect(404);
      expect(body.message).toBe(`Cannot GET ${path}`);
    }
    await http
      .get("/swagger-json")
      .set("Authorization", "Bearer wrong-key-wrong-key-wrong-key-0000")
      .expect(404);
    const { body } = await http
      .get("/swagger-json")
      .set("Authorization", `Bearer ${ADMIN_TEST_KEY}`)
      .expect(200);
    expect(body.openapi).toBeDefined();
    await http.get("/swagger").set("Authorization", `Bearer ${ADMIN_TEST_KEY}`).expect(200);
  });

  it("closes every spelling of the case of the addresses, as the router reads them", async () => {
    const http = await served({ NODE_ENV: "production" });
    for (const path of [
      "/SWAGGER",
      "/Swagger",
      "/Swagger/",
      "/SWAGGER-JSON",
      "/Swagger-Json",
      "/SWAGGER-YAML",
      "/DOCS",
      "/Docs-Json",
      "/DOCS-YAML",
    ]) {
      await http.get(path).expect(404);
    }
    await http.get("/SWAGGER-JSON").set("Authorization", `Bearer ${ADMIN_TEST_KEY}`).expect(200);
  });

  it("sends the old addresses to the new ones for a version, closed as the new ones are", async () => {
    const http = await served({ NODE_ENV: "development" });
    const moved = await http.get("/docs-json?x=1").expect(308);
    expect(moved.headers.location).toBe("/swagger-json?x=1");
    await http.get("/docs").expect(308).expect("Location", "/swagger");
    const production = await served({ NODE_ENV: "production" });
    await production.get("/docs-json").expect(404);
    await production.get("/docs-json").set("Authorization", `Bearer ${ADMIN_TEST_KEY}`).expect(308);
  });

  it("does not take the key from the address", async () => {
    const http = await served({ NODE_ENV: "production" });
    await http.get(`/swagger-json?key=${ADMIN_TEST_KEY}`).expect(404);
  });

  it("stays closed in production when the app has no admin key", async () => {
    const http = await served({ NODE_ENV: "production", ADMIN_API_KEY: "" });
    await http.get("/swagger-json").set("Authorization", "Bearer ").expect(404);
  });

  it("answers anyone in production once API_DOCS is on, and nobody in development once it is off", async () => {
    const open = await served({ NODE_ENV: "production", API_DOCS: "on" });
    await open.get("/swagger-json").expect(200);
    await app?.close();
    const closed = await served({ NODE_ENV: "development", API_DOCS: "off" });
    await closed.get("/swagger-json").expect(404);
  });

  it("leaves the other routes alone", async () => {
    const http = await served({ NODE_ENV: "production" });
    await http.get("/admin/v1/app").expect(401);
  });
});
