// Copied into the API of the small project once Mail is beside the two that use it.
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";

import { startApp } from "#src/testing";

let app: INestApplication;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

it("calls what another extension shares, needed or not", async () => {
  const answer = async (path: string) =>
    (await request(app.getHttpServer()).get(path).expect(200)).body as unknown;
  expect(await answer("/digest")).toEqual({ sent: "mail to ada@example.com", cents: 40 });
  expect(await answer("/notes")).toEqual({
    sent: "mail to ada@example.com",
    from: "shop@example.com",
    subjects: ["Note"],
  });
});
