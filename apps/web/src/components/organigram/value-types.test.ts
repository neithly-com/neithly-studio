import type { TableColumn } from "@repo/element-index";
import { describe, expect, it } from "vitest";

import {
  columnValueType,
  fitsType,
  parameterValueType,
  valueFits,
} from "#src/components/organigram/value-types";

const at = { from: 0, to: 1, line: 1, endLine: 1 };
const column = (type: string, more: Partial<TableColumn> = {}): TableColumn => ({
  name: "a",
  type,
  at,
  ...more,
});

describe("what a value of a column is, as Drizzle gives it (P15)", () => {
  it("gives a yes or no to a boolean, and the list of a text that lists its values", () => {
    expect(columnValueType(column("boolean"))).toEqual({ type: "boolean" });
    expect(columnValueType(column("text", { values: ["draft", "sent"] }))).toEqual({
      type: "enum",
      values: ["draft", "sent"],
    });
    // A column of a pgEnum is read under the name of its enum: its values say it all the same.
    expect(columnValueType(column("parcelState", { values: ["new"] }))).toEqual({
      type: "enum",
      values: ["new"],
    });
    // No value listed: a text, and only a text (#523).
    expect(columnValueType(column("text", { values: [] }))).toEqual({ type: "text" });
    expect(columnValueType(column("text"))).toEqual({ type: "text" });
  });

  it("gives a Date to a timestamp, a text to one in its mode string, and a day to a date", () => {
    expect(columnValueType(column("timestamp"))).toEqual({ type: "date" });
    expect(columnValueType(column("timestamp", { mode: "date" }))).toEqual({ type: "date" });
    expect(columnValueType(column("timestamp", { mode: "string" }))).toEqual({
      type: "text",
      format: "datetime",
    });
    expect(columnValueType(column("date"))).toEqual({ type: "text", format: "date" });
    expect(columnValueType(column("date", { mode: "string" }))).toEqual({
      type: "text",
      format: "date",
    });
    // A day as a Date has no field of its own: an expression gives it.
    expect(columnValueType(column("date", { mode: "date" }))).toBeUndefined();
  });

  it("gives a number to the columns Drizzle reads as one, a text to a numeric or a uuid", () => {
    for (const type of ["integer", "smallint", "serial", "smallserial", "doublePrecision", "real"])
      expect(columnValueType(column(type)), type).toEqual({ type: "number" });
    expect(columnValueType(column("bigint", { mode: "number" }))).toEqual({ type: "number" });
    expect(columnValueType(column("bigserial", { mode: "number" }))).toEqual({ type: "number" });
    // A bigint is a BigInt in its mode bigint: no number for it. A numeric is a text in
    // JavaScript, as a uuid or a varchar (#523).
    expect(columnValueType(column("bigint", { mode: "bigint" }))).toBeUndefined();
    for (const type of ["numeric", "uuid", "varchar"])
      expect(columnValueType(column(type)), type).toEqual({ type: "text" });
    expect(columnValueType(column("jsonb"))).toBeUndefined();
  });

  it("gives nothing to a column that holds a list", () => {
    expect(columnValueType(column("text", { array: true, values: ["a"] }))).toBeUndefined();
    expect(columnValueType(column("integer", { array: true }))).toBeUndefined();
    expect(columnValueType(column("boolean", { array: true }))).toBeUndefined();
  });
});

describe("what a value given to a parameter is, as its type is written (P15)", () => {
  it("gives a yes or no to a boolean, a number, a Date, and the list of a union of texts", () => {
    expect(parameterValueType("boolean")).toEqual({ type: "boolean" });
    expect(parameterValueType(" number ")).toEqual({ type: "number" });
    expect(parameterValueType("Date")).toEqual({ type: "date" });
    expect(parameterValueType('"low" | "high"')).toEqual({ type: "enum", values: ["low", "high"] });
    // Written on its lines, with a bar first, in single quotes, a text twice, a single text.
    expect(parameterValueType("\n  | 'low'\n  | 'high'\n  | 'low'")).toEqual({
      type: "enum",
      values: ["low", "high"],
    });
    expect(parameterValueType('"express"')).toEqual({ type: "enum", values: ["express"] });
  });

  it("gives nothing to a type the index does not resolve, nor to a text the list could not pick", () => {
    for (const type of [
      undefined,
      "string",
      "Priority",
      "boolean[]",
      "Array<number>",
      "{ id: string }",
      '"low" | null',
      '"low" | string',
      "string | undefined",
      '"" | "low"',
      '"a\\"b" | "c"',
      '"a|b"',
      "",
    ])
      expect(parameterValueType(type), String(type)).toBeUndefined();
  });
});

describe("which names fit a field by their type (#516)", () => {
  it("holds back a name of another known type, and nothing else", () => {
    expect(fitsType("string", { type: "text" })).toBe(true);
    expect(fitsType("number", { type: "text" })).toBe(false);
    expect(fitsType("boolean", { type: "number" })).toBe(false);
    expect(fitsType("number", { type: "number" })).toBe(true);
    expect(fitsType("string[]", { type: "text", array: true })).toBe(true);
    expect(fitsType("string", { type: "text", array: true })).toBe(false);
    // A type of another kind is another type (#516): an object, a row of a step.
    expect(fitsType("Order", { type: "text" })).toBe(false);
    expect(fitsType('Awaited<ReturnType<Workflow["rows"]>>', { type: "number" })).toBe(false);
    // A literal, a union holding the type, null or undefined beside it: the same type.
    expect(fitsType('"paid" | "sent"', { type: "text" })).toBe(true);
    expect(fitsType("string | null", { type: "text" })).toBe(true);
    expect(fitsType("number | undefined", { type: "text" })).toBe(false);
    expect(fitsType("0 | 1", { type: "number" })).toBe(true);
    expect(fitsType("true", { type: "boolean" })).toBe(true);
    expect(fitsType("Array<string>", { type: "text", array: true })).toBe(true);
    expect(fitsType("Record<string, number | string>", { type: "text" })).toBe(false);
    // An unknown type of a name, or of the field, holds nothing back.
    expect(fitsType("any", { type: "text" })).toBe(true);
    expect(fitsType("number", { type: "date" })).toBe(false);
    // H2: the text of a `datetime` input field is no Date for a column in its mode "date".
    expect(fitsType("string", { type: "date" })).toBe(false);
    expect(fitsType("Date", { type: "date" })).toBe(true);
    expect(fitsType("Date | null", { type: "date" })).toBe(true);
    expect(fitsType("Date", { type: "text" })).toBe(false);
    expect(fitsType(undefined, { type: "text" })).toBe(true);
    expect(fitsType("number", undefined)).toBe(true);
  });
});

describe("whether a value of the input fits the field it is given to (H2)", () => {
  const moment = { type: "text", format: "datetime" } as const;
  it("gives a day or a moment to a Date, and nothing else", () => {
    expect(valueFits(moment, { type: "date" })).toBe(true);
    expect(valueFits({ type: "text", format: "date" }, { type: "date" })).toBe(true);
    expect(valueFits({ type: "date" }, { type: "date" })).toBe(true);
    expect(valueFits({ type: "text" }, { type: "date" })).toBe(false);
    expect(valueFits({ type: "number" }, { type: "date" })).toBe(false);
    expect(valueFits({ type: "object" }, { type: "date" })).toBe(false);
  });
  it("keeps a Date out of a text, a text out of a number, and the whole input out of any of them", () => {
    expect(valueFits({ type: "date" }, { type: "text" })).toBe(false);
    expect(valueFits(moment, { type: "text", format: "datetime" })).toBe(true);
    expect(valueFits({ type: "text" }, { type: "number" })).toBe(false);
    expect(valueFits({ type: "number" }, { type: "boolean" })).toBe(false);
    expect(valueFits({ type: "object" }, { type: "text" })).toBe(false);
    expect(valueFits({ type: "object" }, { type: "number" })).toBe(false);
  });
  it("takes a list only for a list, and a value of a list only if all its values are there", () => {
    expect(valueFits({ type: "text", array: true }, { type: "text" })).toBe(false);
    expect(valueFits({ type: "enum", values: ["a"] }, { type: "enum", values: ["a", "b"] })).toBe(
      true,
    );
    expect(valueFits({ type: "enum", values: ["c"] }, { type: "enum", values: ["a", "b"] })).toBe(
      false,
    );
    expect(valueFits({ type: "text" }, { type: "enum", values: ["a"] })).toBe(false);
  });
  it("holds nothing back when nothing is expected, or when its code is not read", () => {
    expect(valueFits({ type: "text" }, undefined)).toBe(true);
    expect(valueFits({ type: "code" }, { type: "number" })).toBe(true);
  });
});
