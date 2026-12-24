import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

import { Controller, Get, Post } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { appsHeaders, appUrl, appUrlVariable, callApp } from "#src/apps/apps";
import { ForApps } from "#src/apps/apps-secret.guard";
import { startApp } from "#src/testing";

const SECRET = "a-secret-the-applications-share-in-tests";

@Controller("notifications")
class NotificationsController {
  @Post()
  @ForApps()
  send() {
    return { sent: true };
  }

  @Get("open")
  open() {
    return { open: true };
  }
}

describe("the address of another application", () => {
  it("is named by its identifier", () => {
    expect(appUrlVariable("notifications")).toBe("APP_URL_NOTIFICATIONS");
    expect(appUrlVariable("billing-api")).toBe("APP_URL_BILLING_API");
  });

  it("is read from its variable, without a trailing slash", () => {
    expect(appUrl("billing-api", { APP_URL_BILLING_API: "http://10.0.0.7:3001/" })).toBe(
      "http://10.0.0.7:3001",
    );
  });

  it("says which variable is missing or wrong", () => {
    expect(() => appUrl("billing-api", {})).toThrow("APP_URL_BILLING_API is not set");
    expect(() => appUrl("billing-api", { APP_URL_BILLING_API: "ftp://x" })).toThrow(
      "APP_URL_BILLING_API is not an http(s) address",
    );
  });

  it("needs the secret of the applications to be called", () => {
    expect(() => appsHeaders({})).toThrow("APPS_SECRET is not set");
    expect(appsHeaders({ APPS_SECRET: SECRET })).toEqual({ "x-apps-secret": SECRET });
  });
});

describe("a call from another application", () => {
  /** What the application called received, by request. */
  const received: { url: string; headers: IncomingHttpHeaders }[] = [];
  const server = createServer((req, res) => {
    received.push({ url: req.url ?? "", headers: req.headers });
    res.setHeader("content-type", "application/json");
    res.end('{"sent":true}');
  });
  let url = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  it("goes to its address with the secret, and keeps the headers given", async () => {
    const response = await callApp(
      "notifications",
      "/notifications?team=ops",
      { method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
      { APP_URL_NOTIFICATIONS: url, APPS_SECRET: SECRET },
    );

    expect(await response.json()).toEqual({ sent: true });
    expect(received.at(-1)).toMatchObject({
      url: "/notifications?team=ops",
      headers: { "x-apps-secret": SECRET, "content-type": "application/json" },
    });
  });
});

describe("a route for the applications of the project", () => {
  it("answers the secret they share, and refuses a call without it or with another", async () => {
    const app = await startApp({
      env: { APPS_SECRET: SECRET },
      controllers: [NotificationsController],
    });
    const server = app.getHttpServer();

    await request(server).post("/notifications").set("x-apps-secret", SECRET).expect(201, {
      sent: true,
    });
    const without = await request(server).post("/notifications").expect(401);
    await request(server).post("/notifications").set("x-apps-secret", `${SECRET}-not`).expect(401);
    // The secret is never said back.
    expect(JSON.stringify(without.body)).not.toContain(SECRET);
    // A route without the decorator stays open.
    await request(server).get("/notifications/open").expect(200);
    await app.close();
  });

  it("refuses every call while APPS_SECRET is not set", async () => {
    const app = await startApp({
      env: { APPS_SECRET: "" },
      controllers: [NotificationsController],
    });

    const { body } = await request(app.getHttpServer())
      .post("/notifications")
      .set("x-apps-secret", "")
      .expect(401);
    expect(body.message).toContain("APPS_SECRET is not set");
    await app.close();
  });
});
