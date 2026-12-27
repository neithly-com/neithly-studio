import { describe, expect, it } from "vitest";

import { type Plan, planSchema } from "./plan";
import { startProblems, startsOf } from "./starts";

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
  expect(startsOf([{ plan, extension: null }])).toEqual({
    events: [{ file: "src/pay/paid.event.ts", label: "Payment received", extension: null }],
    workflows: [
      {
        file: "src/thank.workflow.ts",
        label: "Thank",
        extension: null,
        event: "Payment received",
        schedule: null,
        added: true,
      },
      {
        file: "src/clean.workflow.ts",
        label: "Clean up",
        extension: null,
        added: true,
        event: null,
        schedule: { cron: "0 8 * * *", timezone: "UTC" },
      },
      {
        file: "src/weekly.workflow.ts",
        label: "Weekly",
        extension: null,
        added: true,
        event: null,
        schedule: { cron: "30 9 * * 1", timezone: "Europe/Paris" },
      },
    ],
  });
});

it("gives nothing for a plan without either", () => {
  const plan = planOf([{ op: "table", file: "src/a.table.ts", name: "a" }]);
  expect(startsOf([{ plan, extension: null }])).toEqual({
    events: [],
    workflows: [],
  });
});

it("says which extension brings each, and what the project has already", () => {
  const plan = planOf([
    { op: "workflow", file: "src/a.workflow.ts", label: "A", every: "hour" },
    { op: "workflow", file: "src/b.workflow.ts", label: "B", every: "hour" },
    { op: "workflow", file: "src/c.workflow.ts", label: "C", on: "paid" },
  ]);
  // `b` started on an event until now: that it starts by itself is new.
  const before = {
    workflows: [
      { file: "src/a.workflow.ts", label: "A", scheduled: true as const },
      { file: "src/b.workflow.ts", label: "B" },
      { file: "src/c.workflow.ts", label: "C" },
    ],
  };
  const { workflows } = startsOf([
    { plan, extension: null, before },
    { plan, extension: "Stripe" },
  ]);
  expect(workflows.map(({ label, extension, added }) => [label, extension, added])).toEqual([
    ["A", null, false],
    ["B", null, true],
    ["C", null, false],
    ["A", "Stripe", true],
    ["B", "Stripe", true],
    ["C", "Stripe", true],
  ]);
});

it("says a workflow the project has as added when a setting changes its time", () => {
  const at = (every: string) =>
    planOf([{ op: "workflow", file: "src/a.workflow.ts", label: "A", every }]);
  const before = {
    workflows: [{ file: "src/a.workflow.ts", label: "A", scheduled: true as const }],
  };
  const added = (every: string) =>
    startsOf([{ plan: at(every), extension: null, before, now: at("day at 8:00") }]).workflows[0]
      ?.added;
  expect(added("day at 8:00")).toBe(false);
  expect(added("15 minutes")).toBe(true);
});

describe("a plan against the files it installs", () => {
  const event = 'export default event("Paid", {});';
  const workflow = (start: string) =>
    `import paid from "./paid.event";\nexport default workflow("Thank", ${start}, () => 1);`;
  const problems = (start: string, planned: Record<string, unknown>, label = "Paid") =>
    startProblems(
      planOf([
        { op: "event", file: "src/paid.event.ts", label },
        { op: "workflow", file: "src/thank.workflow.ts", label: "Thank", ...planned },
      ]),
      (path) => (path === "src/paid.event.ts" ? event : workflow(start)),
    );
  const said = (file: string) => [
    `${file} does not say what the plan says of it: build the plans again`,
  ];

  it("has nothing to say when both tell the same start", () => {
    expect(problems("{ on: paid }", { on: "paid" })).toEqual([]);
    const time = { every: "day at 8:00", timezone: "Europe/Paris" };
    expect(problems(JSON.stringify(time), time)).toEqual([]);
  });

  it.each([
    ["an event for a time", '{ every: "hour" }', { on: "paid" }],
    ["another time", '{ every: "hour" }', { every: "day at 8:00" }],
    ["no time zone", '{ every: "hour", timezone: "Europe/Paris" }', { every: "hour" }],
    ["another text", "{ on: paid }", { on: "paid", label: "Thanks" }],
  ])("names a workflow whose plan says %s", (_, start, planned) => {
    expect(problems(start, planned)).toEqual(said("src/thank.workflow.ts"));
  });

  it("names a workflow whose option is written with an escape, which is another name", () => {
    const start = '{ every: "hour", "ev\\u0065ry": "minute" }';
    expect(problems(start, { every: "hour" })).toEqual([
      expect.stringContaining("src/thank.workflow.ts: it says what starts it once"),
    ]);
  });

  it("names an event with another text", () => {
    expect(problems("{ on: paid }", { on: "paid" }, "Refunded")).toEqual(said("src/paid.event.ts"));
  });
});
