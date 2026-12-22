import { describe, expect, it } from "vitest";

import { hiddenEffects } from "./helper-effects";

const TIME = `export const clinicDay = (at: Date = new Date()) => at.toISOString();
export function stamp() {
  return Date.now();
}
export const fixed = () => 1;
export const withId = (of: Map<string, number>, id = crypto.randomUUID()) => [of, id];
`;

const workflow = (run: string) => `import { Step, step } from "@repo/workflow";

import { clinicDay, fixed, stamp, stamp as later, withId } from "#src/clinic-time";

const local = () => Math.random();

export class SomeWorkflow {
  async run(input: { day?: Date }) {
${run}
  }

  private now() {
    return new Date();
  }

  @Step()
  async save() {
    return stamp();
  }
}
`;

const found = (run: string) =>
  hiddenEffects(
    { path: "a.workflow.ts", text: workflow(run) },
    new Map([["#src/clinic-time", TIME]]),
  ).map((problem) => problem.message);

describe("the clock and chance behind a helper", () => {
  it.each([
    "clinicDay();",
    "stamp();",
    "local();",
    "this.now();",
    "later();",
    "withId(new Map());",
  ])("finds %s", (call) => {
    expect(found(call)).toHaveLength(1);
  });

  it("says nothing of a step, a pure helper, or a default that is given", () => {
    expect(found("await this.save(); fixed(); clinicDay(input.day);")).toEqual([]);
    expect(found('withId(new Map<string, number>(), "x");')).toEqual([]);
  });

  it.each([
    'await step("now", () => stamp());',
    'await step("now", async () => { return this.now(); });',
  ])("says nothing of a helper inside a step: %s", (call) => {
    expect(found(call)).toEqual([]);
  });
});

describe("the clock one helper further", () => {
  const said = (run: string) => {
    const text = `export class SomeWorkflow {
  async run() {
    ${run}
  }

  private reference() {
    return this.suffix();
  }

  private suffix() {
    return Math.random();
  }
}

const tick = () => Date.now();
const elapsed = () => tick() - 1;
const further = () => elapsed();
`;
    return hiddenEffects({ path: "a.workflow.ts", text }, new Map()).length;
  };

  it("is found through a second function or method of the file, not a third", () => {
    expect(said("elapsed();")).toBe(1);
    expect(said("this.reference();")).toBe(1);
    expect(said("further();")).toBe(0);
  });
});
