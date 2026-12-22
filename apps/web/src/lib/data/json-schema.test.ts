import { describe, expect, it } from "vitest";
import { z } from "zod";

import { exampleOf, fieldsOf, matching, rulesOf, typeOf } from "#src/lib/data/json-schema";

const order = {
  type: "object",
  properties: {
    id: { type: "string", format: "uuid" },
    quantity: { type: "integer", minimum: 1, description: "Combien" },
    status: { type: "string", enum: ["pending", "paid"] },
    note: { type: ["string", "null"], maxLength: 500 },
    customer: {
      type: "object",
      properties: { email: { type: "string", format: "email" } },
      required: ["email"],
    },
    lines: {
      type: "array",
      items: {
        type: "object",
        properties: {
          sku: { type: "string" },
          next: { title: "Line", "x-recursive": true },
        },
      },
    },
  },
  required: ["quantity", "customer"],
};

describe("a JSON Schema, read by the console", () => {
  it("says a type in words", () => {
    expect(typeOf({ type: "string", format: "date-time" })).toBe("date et heure");
    expect(typeOf({ type: "integer", nullable: true })).toBe("entier ou null");
    expect(typeOf({ type: ["string", "null"] })).toBe("texte ou null");
    expect(typeOf({ type: "array", items: { type: "boolean" } })).toBe("liste de booléen");
    expect(typeOf({ anyOf: [{ type: "string" }, { type: "integer" }] })).toBe("texte ou entier");
    expect(typeOf({ title: "Order", "x-recursive": true })).toBe("Order (le même, imbriqué)");
  });

  it("lists the fields of an object, those inside after, by their path", () => {
    expect(fieldsOf(order)).toEqual([
      { path: "id", type: "uuid", required: false, description: null, rules: [] },
      {
        path: "quantity",
        type: "entier",
        required: true,
        description: "Combien",
        rules: ["1 au moins"],
      },
      {
        path: "status",
        type: "texte",
        required: false,
        description: null,
        rules: ['un de : "pending", "paid"'],
      },
      {
        path: "note",
        type: "texte ou null",
        required: false,
        description: null,
        rules: ["500 caractères au plus"],
      },
      { path: "customer", type: "objet", required: true, description: null, rules: [] },
      {
        path: "customer.email",
        type: "adresse e-mail",
        required: true,
        description: null,
        rules: [],
      },
      {
        path: "lines",
        type: "liste de objet",
        required: false,
        description: null,
        rules: [],
      },
      { path: "lines[].sku", type: "texte", required: false, description: null, rules: [] },
      {
        path: "lines[].next",
        type: "Line (le même, imbriqué)",
        required: false,
        description: null,
        rules: [],
      },
    ]);
  });

  it("gives a value that fits: what it requires, else all of it", () => {
    expect(exampleOf(order)).toEqual({ quantity: 1, customer: { email: "nom@exemple.fr" } });
    expect(exampleOf({ type: "object", properties: { a: { type: "boolean" } } })).toEqual({
      a: true,
    });
    expect(exampleOf({ type: "string", example: "ABC-1" })).toBe("ABC-1");
    expect(exampleOf({ type: "array", items: { type: "string", format: "uuid" } })).toEqual([
      "00000000-0000-4000-8000-000000000000",
    ]);
  });
});

describe("the example of a UUID", () => {
  it("is taken by a route that asks for a UUID, of version 4 too", () => {
    const example = exampleOf({ type: "string", format: "uuid" });
    expect(z.uuid().safeParse(example).success).toBe(true);
    expect(z.uuidv4().safeParse(example).success).toBe(true);
  });
});

describe("matching", () => {
  it("puts what a wait asks in the example, key by key, as Postgres reads a match (K24)", () => {
    const example = {
      id: "texte",
      customer: { id: "texte", name: "texte" },
      lines: [{ sku: "a" }],
    };
    expect(
      matching(example, { customer: { id: "c-1" }, lines: [{ sku: "b" }], paid: null }),
    ).toEqual({
      id: "texte",
      customer: { id: "c-1", name: "texte" },
      lines: [{ sku: "b" }],
      paid: null,
    });
    expect(matching(example, undefined)).toEqual(example);
    expect(matching({}, { id: 1 })).toEqual({ id: 1 });
    expect(matching({ customer: "texte" }, { customer: { id: 1 } })).toEqual({
      customer: { id: 1 },
    });
  });
});

describe("an integer with no bound of its own", () => {
  // As `z.int()` writes it in the OpenAPI document.
  const integer = {
    type: "integer",
    minimum: Number.MIN_SAFE_INTEGER,
    maximum: Number.MAX_SAFE_INTEGER,
  };

  it("starts its example at 1, and names no bound", () => {
    expect(exampleOf(integer)).toBe(1);
    expect(rulesOf(integer)).toEqual([]);
  });

  it("starts below the highest value the schema takes", () => {
    expect(exampleOf({ ...integer, maximum: -5 })).toBe(-5);
    expect(exampleOf({ type: "integer", exclusiveMaximum: 0 })).toBe(-1);
  });
});
