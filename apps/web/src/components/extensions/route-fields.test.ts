import { expect, it } from "vitest";

import { overrideOf, rowOf } from "#src/components/extensions/route-fields";

it.each([
  {},
  { path: "/x", access: "closed" as const },
  { access: { role: "admin" }, rateLimit: { requests: 3, seconds: 60 } },
  // The project took the limit of the author away: no field says it, and saving keeps it.
  { access: "key" as const, rateLimit: null },
])("gives back what the project changed on a route: %j", (override) => {
  expect(overrideOf(rowOf(override))).toEqual(override);
});

it("goes by the limit typed over the absence of one", () => {
  const row = { ...rowOf({ rateLimit: null }), requests: "5", seconds: "60" };
  expect(overrideOf(row)).toEqual({ rateLimit: { requests: 5, seconds: 60 } });
});
