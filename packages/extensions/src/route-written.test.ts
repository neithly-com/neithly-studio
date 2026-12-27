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
  ["export const a = 1;", null, null],
])("reads who may call a route and its limit: %s", (text, access, rateLimit) => {
  expect(routeWritten(text)).toEqual({ access, rateLimit });
});
