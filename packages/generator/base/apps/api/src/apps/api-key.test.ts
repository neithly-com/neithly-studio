import { Controller, Get } from "@nestjs/common";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { ForKey } from "#src/apps/api-key.guard";
import { apiEnv } from "#src/env";
import { startApp } from "#src/testing";

const KEY = "a-key-the-callers-of-the-api-have-in-tests";

@Controller("orders")
class OrdersController {
  @Get("private")
  @ForKey()
  secret() {
    return { private: true };
  }

  @Get("open")
  open() {
    return { open: true };
  }
}

describe("API_KEY", () => {
  const keyOf = (key: string | undefined) =>
    apiEnv({
      NODE_ENV: "test",
      DATABASE_URL: "postgres://app:app@localhost:5432/app",
      VALKEY_URL: "redis://localhost:6379",
      API_KEY: key,
    }).API_KEY;

  it("takes 32 to 512 visible ASCII characters, or none", () => {
    expect(keyOf(KEY)).toBe(KEY);
    expect(keyOf(undefined)).toBeUndefined();
    expect(keyOf("")).toBeUndefined();
    expect(() => keyOf("a".repeat(31))).toThrow("Invalid environment variables");
    expect(() => keyOf(`${"a".repeat(16)} ${"a".repeat(16)}`)).toThrow(
      "Invalid environment variables",
    );
  });
});

describe("a route that is not public", () => {
  it("answers the key of the API, and refuses a call without it or with another", async () => {
    const app = await startApp({ env: { API_KEY: KEY }, controllers: [OrdersController] });
    const server = app.getHttpServer();

    await request(server)
      .get("/orders/private")
      .set("x-api-key", KEY)
      .expect(200, { private: true });
    const without = await request(server).get("/orders/private").expect(401);
    await request(server).get("/orders/private").set("x-api-key", `${KEY}-not`).expect(401);
    // The key is never said back.
    expect(JSON.stringify(without.body)).not.toContain(KEY);
    // A public route answers without a key.
    await request(server).get("/orders/open").expect(200, { open: true });
    await app.close();
  });

  it("refuses every call while API_KEY is not set, even an empty key", async () => {
    const app = await startApp({ env: { API_KEY: "" }, controllers: [OrdersController] });

    const { body } = await request(app.getHttpServer())
      .get("/orders/private")
      .set("x-api-key", "")
      .expect(401);
    expect(body.message).toContain("API_KEY is not set");
    await request(app.getHttpServer()).get("/orders/open").expect(200);
    await app.close();
  });
});
