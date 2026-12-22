import { describe, expect, it } from "vitest";

import { hiddenEffects } from "./helper-effects";

const TIME = `export const clinicDay = (at: Date = new Date()) => at.toISOString();
export function stamp() {
  return Date.now();
}
export const fixed = () => 1;
`;

const workflow = (run: string) => `import { Step } from "@repo/workflow";

import { clinicDay, fixed, stamp } from "#src/clinic-time";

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
  it.each(["clinicDay();", "stamp();", "local();", "this.now();"])("finds %s", (call) => {
    expect(found(call)).toHaveLength(1);
  });

  it("says nothing of a step, a pure helper, or a default that is given", () => {
    expect(found("await this.save(); fixed(); clinicDay(input.day);")).toEqual([]);
  });
});
