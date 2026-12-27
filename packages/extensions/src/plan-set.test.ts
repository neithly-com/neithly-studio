import { describe, expect, it } from "vitest";

import { buildPlans } from "./build";
import { planSchema, problemsOfPlan } from "./plan";

// The values a plan starts a data file with (ADR 0112).

const plan = (...operations: object[]) =>
  planSchema.parse({
    plan: 1,
    settings: {},
    operations: [{ op: "files", paths: ["data/scope.json", "src/a.ts"] }, ...operations],
  });
const withSet = (values: object) => ({
  plan: 1,
  settings: {},
  operations: [{ op: "files", paths: ["data/scope.json"] }, set("data/scope.json", values)],
});
const set = (file: string, values: object) => ({ op: "set", file, values });

describe("the set operation of a plan", () => {
  it("is valid for a JSON file the plan copies", () => {
    const valid = plan(set("data/scope.json", { "groups.source": "table", "groups.parent": true }));
    expect(problemsOfPlan(valid, "scope")).toEqual([]);
  });

  it("is refused for a file the plan does not copy, or one that is not JSON", () => {
    expect(problemsOfPlan(plan(set("data/other.json", { a: 1 })), "scope")).toHaveLength(1);
    expect(problemsOfPlan(plan(set("src/a.ts", { a: 1 })), "scope")).toHaveLength(1);
  });

  it("is refused twice for one file, and with a path or a count that is not allowed", () => {
    const twice = plan(set("data/scope.json", { a: 1 }), set("data/scope.json", { b: 2 }));
    expect(problemsOfPlan(twice, "scope")).toHaveLength(1);
    expect(planSchema.safeParse(withSet({ "a..b": 1 })).success).toBe(false);
    expect(planSchema.safeParse(withSet({})).success).toBe(false);
  });
});

describe("initial values of an extension, built into its plans", () => {
  const files = { "data/scope.json": "{}\n", "src/a.ts": "export {};\n" };

  it("make one set operation in the plan of each choice that has values", () => {
    const { plans, problems } = buildPlans(
      {
        id: "acme/scope",
        targets: ["nestjs"],
        settings: { groups: { type: "choice", options: ["none", "table"], default: "none" } },
        initial: {
          "data/scope.json": ({ settings }) =>
            settings.groups === "table" ? { "groups.source": "table" } : {},
        },
      },
      files,
    );
    expect(problems).toEqual([]);
    const setsOf = (key: string) =>
      plans.find((each) => each.key === key)?.plan.operations.filter(({ op }) => op === "set");
    expect(setsOf("groups=none")).toEqual([]);
    expect(setsOf("groups=table")).toEqual([
      { op: "set", file: "data/scope.json", values: { "groups.source": "table" } },
    ]);
  });
});
