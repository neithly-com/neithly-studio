import { describe, expect, it } from "vitest";
import { z } from "zod";

import { defineHook, defineProvider, defineRoute } from "./index";
import { authenticate, callHook, callRoute, RateLimiter } from "./testing";

const greet = defineRoute({
  method: "POST",
  path: "/greet",
  access: "public",
  input: { body: z.object({ name: z.string().min(1) }) },
  rateLimit: { requests: 1, seconds: 60 },
  handle: ({ body, env, settings, services }) => ({
    status: 200,
    body: {
      text: `${settings.loud ? "HELLO" : "Hello"} ${body.name}${env.GREET_SUFFIX ?? ""}`,
      from: services.name,
    },
  }),
});

const admin = defineRoute({
  method: "GET",
  path: "/admin",
  access: { role: "admin" },
  enabled: (settings) => settings.admin === true,
  handle: ({ user }) => ({ status: 200, body: { id: user?.id } }),
});

const keyed = defineRoute({
  method: "GET",
  path: "/keyed",
  access: "key",
  handle: () => ({ status: 204 }),
});

const bearer = defineProvider({
  kind: "auth",
  name: "bearer",
  authenticate: (request, { env }) =>
    request.headers.authorization === `Bearer ${env.TOKEN}` ? { id: "u1", roles: ["admin"] } : null,
});

describe("calling a route in a test", () => {
  it("gives it its input, its variables, its settings and its services", async () => {
    expect(
      await callRoute(
        greet,
        { body: { name: "Ada" } },
        { env: { GREET_SUFFIX: "!" }, settings: { loud: true }, services: { name: "db" } },
      ),
    ).toEqual({ status: 200, body: { text: "HELLO Ada!", from: "db" } });
  });

  it("validates its input and keeps its rate limit across calls given one limiter", async () => {
    expect(await callRoute(greet, { body: { name: "" } })).toMatchObject({
      status: 400,
      body: { issues: [{ in: "body", path: "name" }] },
    });
    const limiter = new RateLimiter();
    await callRoute(greet, { body: { name: "Ada" } }, { limiter });
    expect(await callRoute(greet, { body: { name: "Ada" } }, { limiter })).toMatchObject({
      status: 429,
    });
  });

  it("asks who calls: a user given, a provider, a role, the key of the API", async () => {
    const settings = { admin: true };
    expect(await callRoute(admin, {}, { settings })).toMatchObject({ status: 401 });
    expect(
      await callRoute(admin, {}, { settings, user: { id: "u2", roles: ["viewer"] } }),
    ).toMatchObject({ status: 403 });
    expect(
      await callRoute(
        admin,
        { headers: { authorization: "Bearer t" } },
        { settings, env: { TOKEN: "t" }, providers: [bearer] },
      ),
    ).toEqual({ status: 200, body: { id: "u1" } });
    expect(
      await callRoute(keyed, { headers: { "x-api-key": "k" } }, { env: { API_KEY: "k" } }),
    ).toMatchObject({ status: 204 });
    expect(
      await callRoute(keyed, { headers: { "x-api-key": "x" } }, { env: { API_KEY: "k" } }),
    ).toMatchObject({ status: 401 });
  });

  it("answers 404 for a route its settings leave out", async () => {
    expect(await callRoute(admin, {}, { settings: { admin: false } })).toMatchObject({
      status: 404,
    });
  });
});

describe("calling a hook in a test", () => {
  it("gives its answer, or none when the request goes on", async () => {
    const hook = defineHook({
      at: "api.request@1",
      run: ({ ip }, { env }) => (ip === env.BLOCKED ? { status: 403 } : undefined),
    });
    const env = { BLOCKED: "10.0.0.1" };
    expect(await callHook(hook, { path: "/orders" }, { env })).toBeUndefined();
    expect(await callHook(hook, { path: "/orders", ip: "10.0.0.1" }, { env })).toEqual({
      status: 403,
    });
    expect(await callHook(hook, { path: "/health", ip: "10.0.0.1" }, { env })).toBeUndefined();
  });
});

describe("asking a provider in a test", () => {
  it("says who calls with these headers, with the variables given", async () => {
    expect(
      await authenticate(bearer, { authorization: "Bearer t" }, { env: { TOKEN: "t" } }),
    ).toEqual({ id: "u1", roles: ["admin"] });
    expect(await authenticate(bearer, {}, { env: { TOKEN: "t" } })).toBeNull();
  });
});
