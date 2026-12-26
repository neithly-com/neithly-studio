import { expect, it } from "vitest";

import { type Plan, planSchema } from "./plan";
import { startsOf } from "./starts";

const planOf = (operations: unknown[]): Plan =>
  planSchema.parse({ plan: 1, settings: {}, operations });

it("says what starts each workflow: the text of its event, or its time and time zone", () => {
  const plan = planOf([
    { op: "workflow", file: "src/thank.workflow.ts", label: "Thank", on: "paid" },
    { op: "event", file: "src/pay/paid.event.ts", label: "Payment received" },
    { op: "workflow", file: "src/clean.workflow.ts", label: "Clean up", every: "day at 8:00" },
    {
      op: "workflow",
      file: "src/weekly.workflow.ts",
      label: "Weekly",
      every: "monday at 9:30",
      timezone: "Europe/Paris",
    },
  ]);
  expect(startsOf(plan)).toEqual({
    events: [{ file: "src/pay/paid.event.ts", label: "Payment received" }],
    workflows: [
      { file: "src/thank.workflow.ts", label: "Thank", event: "Payment received", schedule: null },
      {
        file: "src/clean.workflow.ts",
        label: "Clean up",
        event: null,
        schedule: { cron: "0 8 * * *", timezone: "UTC" },
      },
      {
        file: "src/weekly.workflow.ts",
        label: "Weekly",
        event: null,
        schedule: { cron: "30 9 * * 1", timezone: "Europe/Paris" },
      },
    ],
  });
});

it("gives nothing for a plan without either", () => {
  expect(startsOf(planOf([{ op: "table", file: "src/a.table.ts", name: "a" }]))).toEqual({
    events: [],
    workflows: [],
  });
});
