import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { parseDefinition, validateDefinition } from "./index";

// The documents are edited as loose JSON, to break them.
// oxlint-disable-next-line typescript/no-explicit-any -- the tests reach deep into documents they break
type Json = any;

const FIXTURES = join(import.meta.dirname, "fixtures", "boutique");

function folder(name: string): Json[] {
  return readdirSync(join(FIXTURES, name)).map((file) =>
    JSON.parse(readFileSync(join(FIXTURES, name, file), "utf8")),
  );
}

const address = (): Json => ({
  id: "address",
  version: 1,
  module: "orders",
  fields: { street: { type: "string" }, city: { type: "string" } },
});

function documents(types: Json[], edit: (docs: Json) => void = () => {}) {
  const docs: Json = {
    project: JSON.parse(readFileSync(join(FIXTURES, "project.json"), "utf8")),
    apps: folder("apps"),
    tables: folder("data"),
    events: folder("events"),
    workflows: folder("workflows"),
    routes: [],
    types,
    blocks: folder("blocks"),
  };
  edit(docs);
  return docs;
}

describe("shared types", () => {
  it("joins the fields of a type to the input of a workflow and a route, and the payload of an event", () => {
    const docs = documents([address()], (all) => {
      all.workflows[0].uses = ["address"];
      all.events.push({ id: "address.changed", version: 1, payload: {}, uses: ["address"] });
    });
    const { issues, definition } = parseDefinition(docs);
    expect(issues).toEqual([]);
    expect(Object.keys(definition!.workflows[0]!.input ?? {})).toEqual(
      expect.arrayContaining(["street", "city"]),
    );
    expect(
      Object.keys(definition!.events.find((event) => event.id === "address.changed")!.payload),
    ).toEqual(expect.arrayContaining(["street", "city"]));
  });

  it("accepts a project with no types at all", () => {
    const { types: _types, ...before } = documents([]);
    expect(validateDefinition(before)).toEqual([]);
  });

  it("refuses a type that does not exist", () => {
    const issues = validateDefinition(
      documents([], (all) => {
        all.workflows[0].uses = ["nowhere"];
      }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({ code: "unknown_type", path: "uses.0" }),
    );
  });

  it("refuses a field named by a type and by the document, or by two types", () => {
    const issues = validateDefinition(
      documents([address(), { ...address(), id: "place" }], (all) => {
        all.workflows[0].uses = ["address", "place"];
      }),
    );
    expect(issues.filter((issue) => issue.code === "duplicate_field").length).toBeGreaterThan(0);

    const own = validateDefinition(
      documents([address()], (all) => {
        all.workflows[0].uses = ["address"];
        all.workflows[0].input = { ...all.workflows[0].input, street: { type: "string" } };
      }),
    );
    expect(own).toContainEqual(expect.objectContaining({ code: "duplicate_field" }));
  });

  it("refuses two types with one id, and a type with a field that is not valid", () => {
    expect(validateDefinition(documents([address(), address()]))).toContainEqual(
      expect.objectContaining({ code: "duplicate_id" }),
    );
    expect(
      validateDefinition(documents([{ ...address(), fields: { Bad: { type: "string" } } }])),
    ).not.toEqual([]);
  });
});
