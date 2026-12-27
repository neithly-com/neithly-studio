import { describe, expect, it } from "vitest";

import { lineOf } from "./json-lines";

const source = `{
  "ui": 1,
  "title": { "key": "a" },
  "body": [
    { "type": "text" },
    {
      "type": "field",
      "label": 3
    }
  ]
}`;

describe("lineOf", () => {
  it("finds a value by its path", () => {
    expect(lineOf(source, ["title"])).toBe(3);
    expect(lineOf(source, ["body", 0, "type"])).toBe(5);
    expect(lineOf(source, ["body", 1, "label"])).toBe(8);
    expect(lineOf(source, ["body", 1])).toBe(6);
  });

  it("gives the first line for the root or a path that leads nowhere", () => {
    expect(lineOf(source, [])).toBe(1);
    expect(lineOf(source, ["nothing", 4])).toBe(1);
  });
});
