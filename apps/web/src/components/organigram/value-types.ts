import type { SchemaField, TableColumn } from "@repo/element-index";

// What a value of the drawer is (P15), as the schema of the field it is given to says it, the
// column of the table a database step writes or compares, or the type of the parameter a call
// fills: a fixed value then has the control of its type, a boolean its Oui | Non, a list of
// values its list, a day or a moment its field.

/** What a value is: its type, a list of them or not, the values of a list, the format of a text. */
export type ValueType = Pick<SchemaField, "type" | "array" | "values" | "format">;

/** The functions of Drizzle whose column holds a JavaScript number. */
const NUMBERS = new Set([
  "integer",
  "smallint",
  "serial",
  "smallserial",
  "doublePrecision",
  "real",
]);

/** The functions of Drizzle whose column holds a number that JavaScript gets as a text. */
const DECIMALS = new Set(["bigint", "bigserial", "numeric", "decimal"]);

/**
 * The functions of Drizzle whose column holds a text, whatever is written in it: its fixed value
 * is a text and nothing else (#523), and a name of another type is greyed in its references.
 */
const TEXTS = new Set(["text", "varchar", "char", "uuid", "citext", "numeric", "decimal"]);

/**
 * Whether a total adds up a column (J16): it holds a number, an integer of any size or a decimal,
 * which `mapWith(Number)` gives as a number. Not a column that holds a list.
 */
export const summable = (column: TableColumn) =>
  !column.array && (NUMBERS.has(column.type) || DECIMALS.has(column.type));

/**
 * What a value of a column is, as Drizzle gives it to its query: the values a text lists; a yes or
 * no; a `timestamp` a Date, a text in its mode "string"; a `date` a text, a Date in its mode
 * "date", which has no field of a day; a number. A `bigint` is a number in its mode "number" only,
 * and a `numeric` a text; a `text`, a `varchar`, a `uuid` a text. None for the others, and for a
 * column that holds a list.
 */
export function columnValueType(column: TableColumn): ValueType | undefined {
  if (column.array) return undefined;
  if (column.values && column.values.length > 0) return { type: "enum", values: column.values };
  switch (column.type) {
    case "boolean":
      return { type: "boolean" };
    case "timestamp":
      return column.mode === "string" ? { type: "text", format: "datetime" } : { type: "date" };
    case "date":
      return column.mode === "date" ? undefined : { type: "text", format: "date" };
    case "bigint":
    case "bigserial":
      return column.mode === "number" ? { type: "number" } : undefined;
    default:
      return NUMBERS.has(column.type)
        ? { type: "number" }
        : TEXTS.has(column.type)
          ? { type: "text" }
          : undefined;
  }
}

/**
 * Whether a field of the input holds a day or a moment, which `new Date(…)` makes a Date: a `date`
 * or a `datetime` text, or a Date itself (H2).
 */
export const holdsMoment = (value: ValueType) =>
  !value.array &&
  (value.type === "date" ||
    (value.type === "text" && (value.format === "date" || value.format === "datetime")));

/**
 * Whether a value the schema of the input describes (a field, or the input whole) can be given to
 * a value of `expected` as it is, or once `new Date(…)` is put around it (H2). Certain, unlike
 * {@link fitsType}, which goes by the name TypeScript gives: a field of the input has its type
 * written by its own schema, so one that does not fit is refused, where a name of another type is
 * only greyed. A field whose code is not read (`code`) and a field with nothing expected of it fit.
 */
export function valueFits(held: ValueType, expected: ValueType | undefined): boolean {
  if (!expected || held.type === "code" || expected.type === "code") return true;
  if (Boolean(held.array) !== Boolean(expected.array)) return false;
  switch (expected.type) {
    case "date":
      return holdsMoment(held);
    case "text":
      // A union of texts is a text; a Date is not one, and neither is a number.
      return held.type === "text" || held.type === "enum";
    case "number":
    case "boolean":
      return held.type === expected.type;
    case "enum":
      if (held.type !== "enum") return false;
      return (
        held.values === undefined ||
        expected.values === undefined ||
        held.values.every((one) => expected.values?.includes(one))
      );
    case "object":
      return held.type === "object";
  }
}

/** A text of TypeScript written without an escape: `"paid"`, `'paid'`. */
const LITERAL = /^\s*(?:"([^"\\n]*)"|'([^'\\n]*)')\s*$/;

/**
 * What a value given to a parameter is, as its type is written: a yes or no for `boolean`, a
 * number, a Date, and the values of a union of texts (`"low" | "high"`), a list. None for the
 * others, whose type the index does not resolve: a name (`Priority`), a list, an object, a union
 * with another type (`string | null`), an empty text, which the list could not pick.
 */
export function parameterValueType(type: string | undefined): ValueType | undefined {
  const written = type?.trim();
  switch (written) {
    case undefined:
      return undefined;
    case "boolean":
      return { type: "boolean" };
    case "number":
      return { type: "number" };
    case "Date":
      return { type: "date" };
  }
  const values = new Set<string>();
  for (const member of written.replace(/^\|/, "").split("|")) {
    const text = LITERAL.exec(member);
    const value = text?.[1] ?? text?.[2];
    if (!value) return undefined;
    values.add(value);
  }
  return { type: "enum", values: [...values] };
}

/** A member of a union that a field of `wanted` takes, as TypeScript writes it. */
function memberFits(member: string, wanted: string, array: boolean): boolean {
  if (array) {
    const item =
      /^(?:readonly\s+)?(.+)\[\]$/.exec(member)?.[1] ??
      /^(?:Readonly)?Array<(.+)>$/.exec(member)?.[1];
    return item !== undefined && memberFits(item.replace(/^\((.*)\)$/, "$1"), wanted, false);
  }
  if (member === wanted) return true;
  // A Date is only a Date: the text of a `datetime` field is refused by Drizzle for a column in
  // its mode "date", and the commit fails far from the field (H2).
  if (wanted === "Date") return false;
  if (wanted === "string") return /^(?:"[^"]*"|'[^']*'|`[^`]*`)$/.test(member);
  if (wanted === "number") return /^-?\d+(?:\.\d+)?$/.test(member);
  return wanted === "boolean" && (member === "true" || member === "false");
}

/**
 * Whether a name of the type TypeScript gives it can be the value of a field expecting a text, a
 * number, a yes or no or a Date (#516, H2, feedback p. 21): its type, a literal of it, or a union holding one
 * (`string | null`). Any other type is another (`Order`, `Input`, a step's row): the reference
 * shows it greyed, after the others, and takes it all the same. A name whose type is not known
 * (`any`, none given), or a field with no such type, is never held back.
 */
export function fitsType(hint: string | undefined, expected: ValueType | undefined): boolean {
  const written = hint?.trim();
  if (!written || !expected) return true;
  const wanted =
    expected.type === "text"
      ? "string"
      : expected.type === "number" || expected.type === "boolean"
        ? expected.type
        : expected.type === "date"
          ? "Date"
          : undefined;
  if (!wanted || written === "any" || written === "unknown") return true;
  // The members of a union at its top: a `|` inside brackets or quotes belongs to a member.
  const members: string[] = [];
  let depth = 0;
  let quote: string | undefined;
  let start = 0;
  for (let at = 0; at < written.length; at++) {
    const char = written[at]!;
    if (quote) {
      if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'" || char === "`") quote = char;
    else if ("<([{".includes(char)) depth++;
    else if (">)]}".includes(char)) depth--;
    else if (char === "|" && depth === 0) {
      members.push(written.slice(start, at).trim());
      start = at + 1;
    }
  }
  members.push(written.slice(start).trim());
  return members
    .filter((member) => member !== "" && member !== "null" && member !== "undefined")
    .some((member) => memberFits(member, wanted, expected.array === true));
}

/** The types whose members are those of the language (`length`, `toFixed`), no data of the run. */
const BUILT_IN = new Set(["string", "number", "boolean", "bigint", "Date", "null", "undefined"]);

/**
 * Whether the fields of a name are worth listing among the references: not for a text, a number,
 * a date or a list, whose properties (`id.length`) every value has. A name with no type the code
 * writes (the result of a step) may be an object: it is asked.
 */
export function hasOwnFields(type: string | undefined) {
  if (type === undefined) return true;
  const parts = type.split("|").map((part) => part.trim());
  return !parts.every(
    (part) =>
      BUILT_IN.has(part) ||
      part.endsWith("[]") ||
      part.startsWith("Array<") ||
      part.startsWith("ReadonlyArray<"),
  );
}
