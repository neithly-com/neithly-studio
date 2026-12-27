// Copied into the API of the small project while Notes is there without Mail.
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, it } from "vitest";

import { startApp } from "#src/testing";

let app: INestApplication;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

it("does without an extension that is not there", async () => {
  await request(app.getHttpServer())
    .get("/notes")
    .expect(200, { sent: "nobody to send it", from: "nobody", subjects: [] });
});
