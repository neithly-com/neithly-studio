import { expect, it } from "vitest";

import { overrideOf, rowOf, withLimit } from "#src/components/extensions/route-fields";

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

it("means the limit of the author once one was typed and emptied, not before", () => {
  const unlimited = rowOf({ rateLimit: null });
  expect(overrideOf(withLimit(unlimited, { requests: "a" }))).toEqual({ rateLimit: null });
  const typed = withLimit(withLimit(unlimited, { requests: "5" }), { seconds: "60 s" });
  expect(overrideOf(typed)).toEqual({ rateLimit: { requests: 5, seconds: 60 } });
  expect(overrideOf(withLimit(withLimit(typed, { requests: "" }), { seconds: "" }))).toEqual({});
});
