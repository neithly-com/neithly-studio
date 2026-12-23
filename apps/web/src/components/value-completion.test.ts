import { describe, expect, it } from "vitest";

import {
  bodyOfCheck,
  checkOfBody,
  completeValue,
  membersOfType,
} from "#src/components/value-completion";

const ask = (members: string[], typed: string) =>
  completeValue(members)({ typed, caret: typed.length }, new AbortController().signal);

describe("what a check over value proposes (R24)", () => {
  it("proposes value where a word starts, and no other name", async () => {
    expect((await ask(["end"], "va")).items.map((item) => item.label)).toEqual(["value"]);
    expect((await ask(["end"], "x > ")).items.map((item) => item.label)).toEqual(["value"]);
    expect((await ask(["end"], "zz")).items).toEqual([]);
    // The member of something else is not `value`.
    expect((await ask(["end"], "other.va")).items).toEqual([]);
  });

  it("proposes the members after value., from where the word starts", async () => {
    const answer = await ask(["start", "end"], "value.e");
    expect(answer.start).toBe(6);
    expect(answer.items.map((item) => item.label)).toEqual(["start", "end"]);
  });

  it("knows what a text, a list and a number have", () => {
    expect(membersOfType("text", false)).toContain("startsWith");
    expect(membersOfType("number", true)).toContain("some");
    expect(membersOfType("number", false)).toEqual([]);
  });

  it("shows a function of value as its body, and writes the body back as one", () => {
    expect(bodyOfCheck("(value) => value.end > value.start")).toBe("value.end > value.start");
    expect(bodyOfCheck("value => value > 0")).toBe("value > 0");
    expect(bodyOfCheck("(day) => isWorkday(day)")).toBeUndefined();
    expect(bodyOfCheck("isWorkday")).toBeUndefined();
    expect(checkOfBody(" value > 0 ")).toBe("(value) => value > 0");
  });
});
