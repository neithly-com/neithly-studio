import { expect, it } from "vitest";

import { routeWritten } from "./route-written";

const LIMIT = { requests: 10, seconds: 60 };

it.each([
  ['route.post("/a", { access: "public", limit: "10/min" }, () => 1)', "public", LIMIT],
  [
    'defineRoute({ method: "GET", rateLimit: { seconds: 60, requests: 10 }, access: "user" })',
    "user",
    LIMIT,
  ],
  // Not what its handler holds, nor a comment, nor a constant.
  [
    'route.get("/a", { access: "key" }, () => ({ rateLimit: { requests: 1, seconds: 1 } }))',
    "key",
    null,
  ],
  ['// limit: "10/min"\nroute.get("/a", { access }, () => 1)', null, null],
  ['route.get("/a", { access: "key", limit: "10/week" }, () => 1)', "key", null],
  // The words of a text say nothing, and a spread may change what is before it.
  [
    `route.get("/a", { summary: "access: 'user', limit: '10/min'", access: "public" }, () => 1)`,
    "public",
    null,
  ],
  ['route.get("/a", { access: "user", ...shared }, () => 1)', null, null],
  ['route.get("/a", { ...shared, access: "user", limit: "10/min" }, () => 1)', "user", LIMIT],
  ['route.get("/a", { access: open ? "public" : "user" }, () => 1)', null, null],
  ['route.get("/a", { access: "user" as const }, () => 1)', "user", null],
  // Only its own options, given as such.
  ['route.get("/a", shared, () => ({ access: "public" }))', null, null],
  ['route.get("/a", withDefaults({ access: "public" }), () => 1)', null, null],
  ['defineRoute(config); const other = { access: "public" };', null, null],
  [
    'defineRoute({ access: "user", run: () => route.get("/x", { access: "public" }) })',
    "user",
    null,
  ],
  ["export const a = 1;", null, null],
])("reads who may call a route and its limit: %s", (text, access, rateLimit) => {
  expect(routeWritten(text)).toEqual({ access, rateLimit });
});
