import { Body, Controller, Post } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { ForKey } from "#src/apps/api-key.guard";
import { startApp } from "#src/testing";

const KEY = "a-key-the-callers-of-the-api-have-in-tests";

@Controller("body-errors-probe")
class BodyErrorsProbeController {
  @Post("private")
  @ForKey()
  secret(@Body({ schema: z.object({ a: z.int() }) }) body: { a: number }) {
    return body;
  }

  @Post("open")
  open(@Body({ schema: z.object({ a: z.int() }) }) body: { a: number }) {
    return body;
  }
}

describe("a body that cannot be read", () => {
  let server: ReturnType<Awaited<ReturnType<typeof startApp>>["getHttpServer"]>;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const app = await startApp({ env: { API_KEY: KEY }, controllers: [BodyErrorsProbeController] });
    server = app.getHttpServer();
    close = () => app.close();
  });
  afterAll(() => close?.());

  const send = (path: string, body: string, key?: string) => {
    const call = request(server).post(path).set("content-type", "application/json");
    return (key ? call.set("x-api-key", key) : call).send(body);
  };

  it("answers 401 to a caller with no key before it says the body is broken", async () => {
    await send("/body-errors-probe/private", "{broken").expect(401);
    await send(
      "/body-errors-probe/private",
      "{broken",
      "another-key-than-the-one-of-the-api",
    ).expect(401);
  });

  it("says the body is broken to a caller the guards let through, or on a public route", async () => {
    const { body } = await send("/body-errors-probe/private", "{broken", KEY).expect(400);
    expect(body).toMatchObject({ statusCode: 400, error: "Bad Request" });
    await send("/body-errors-probe/open", "{broken").expect(400);
  });

  it("keeps the status of a body that is too large, after the guards", async () => {
    const large = JSON.stringify({ a: "x".repeat(200_000) });
    await send("/body-errors-probe/private", large).expect(401);
    await send("/body-errors-probe/private", large, KEY).expect(413);
  });

  it("still reads a body that is right", async () => {
    const { body } = await send("/body-errors-probe/private", '{"a":3}', KEY).expect(201);
    expect(body).toEqual({ a: 3 });
  });
});
