import { expect, it } from "vitest";

import { moduleOf } from "#src/components/route-blocks";

// The import a route writes for the workflow it runs: `#src/…` in one application, none across two.

it("imports a workflow of the same application as #src", () => {
  expect(
    moduleOf("apps/api/src/orders/orders.controller.ts", "apps/api/src/billing/pay.workflow.ts"),
  ).toBe("#src/billing/pay.workflow");
});

it("gives nothing for a workflow of another application", () => {
  expect(
    moduleOf("apps/api/src/orders/orders.controller.ts", "apps/other/src/pay.workflow.ts"),
  ).toBeUndefined();
  expect(
    moduleOf("apps/api/src/a.controller.ts", "packages/x/src/pay.workflow.ts"),
  ).toBeUndefined();
});
