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
