import { describe, expect, it } from "vitest";

import {
  type InitialValues,
  initialOperations,
  type SetValues,
  setValues,
  startedWith,
} from "./set-values";

const FILE = `${JSON.stringify({ version: 1, groups: { source: "none", hierarchical: false } }, null, 2)}\n`;

describe("setValues", () => {
  it("writes each value at its path and keeps the rest of the file", () => {
    const written = setValues(FILE, { "groups.source": "table", "groups.hierarchical": true });
    expect(written).toEqual({
      content: `${JSON.stringify({ version: 1, groups: { source: "table", hierarchical: true } }, null, 2)}\n`,
    });
  });

  it("makes a path that does not exist yet", () => {
    const written = setValues(FILE, { "people.table": "users" });
    expect(written).toEqual({
      content: `${JSON.stringify({ version: 1, groups: { source: "none", hierarchical: false }, people: { table: "users" } }, null, 2)}\n`,
    });
  });

  it("refuses a path that crosses something other than an object", () => {
    expect(setValues(FILE, { "version.next": 2 })).toEqual({
      code: "setCrossed",
      key: "version",
      at: "version.next",
    });
  });

  it("refuses a file that is not a JSON object", () => {
    expect(setValues("not json", { a: 1 })).toEqual({ code: "setNotJson" });
    expect(setValues("[1]", { a: 1 })).toEqual({ code: "setNotJson" });
  });
});

describe("startedWith", () => {
  const plan = {
    operations: [
      { op: "files" as const, paths: ["data/scope.json"] },
      { op: "set" as const, file: "data/scope.json", values: { "groups.source": "column" } },
    ],
  };

  it("applies the operations that name the file, and none for another", () => {
    expect(startedWith(plan, "data/other.json", FILE)).toBeUndefined();
    const started = startedWith(plan, "data/scope.json", FILE);
    expect(started).toHaveProperty("content");
    expect(started && "content" in started ? JSON.parse(started.content).groups.source : "").toBe(
      "column",
    );
  });
});

describe("initialOperations", () => {
  it("asks for the values of the settings chosen, and for none when the author gives none", () => {
    const initial: InitialValues = {
      "data/scope.json": ({ settings }) =>
        settings.groups === "none" ? {} : { "groups.source": String(settings.groups) },
    };
    expect(initialOperations(initial, { settings: { groups: "none" }, target: "nestjs" })).toEqual(
      [],
    );
    expect(initialOperations(initial, { settings: { groups: "table" }, target: "nestjs" })).toEqual(
      [{ op: "set", file: "data/scope.json", values: { "groups.source": "table" } }],
    );
  });
});
