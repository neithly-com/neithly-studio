// Copied into the API of the small project once the witness extension is added to it.
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";

import { startApp } from "#src/testing";

let app: INestApplication;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

it("sees the requests of the application through the module of an extension", async () => {
  const { headers } = await request(app.getHttpServer()).get("/health").expect(200);
  expect(headers["x-witness"]).toBe("seen");
});

it("lets an extension answer in place of a route, never of the health nor of the admin API", async () => {
  const stopped = (path: string) => request(app.getHttpServer()).get(path).set("x-stop", "1");
  await stopped("/orders").expect(418, { by: "witness" });
  await stopped("/health").expect(200);
  // Its own refusal, for want of the key.
  await stopped("/admin/v1/logs").expect(401);
});
