import { z } from "zod";

/**
 * A query holds text only, and the input of a workflow keeps its types: a GET or DELETE route
 * refused every number, boolean and list. The text is read as the type the schema asks for,
 * by the pipe rather than by each route, so a field added to the input later is read too. What
 * does not read as that type is left as sent, for the schema to refuse.
 */
export function readQuery(shape: z.ZodObject["shape"], query: unknown) {
  if (typeof query !== "object" || query === null) return query;
  return Object.fromEntries(
    Object.entries(query).map(([name, value]) => {
      const field = Object.hasOwn(shape, name) ? shape[name] : undefined;
      return [name, field ? fromText(field, value) : value];
    }),
  );
}

function fromText(schema: z.core.$ZodType, value: unknown): unknown {
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault
  ) {
    return fromText(schema.unwrap(), value);
  }
  if (schema instanceof z.ZodArray) {
    // A list of one value is written once, and arrives alone.
    return [value].flat().map((item) => fromText(schema.element, item));
  }
  if (typeof value !== "string") return value;
  if (schema instanceof z.ZodNumber) {
    const number = Number(value);
    return value.trim() !== "" && Number.isFinite(number) ? number : value;
  }
  if (schema instanceof z.ZodBoolean && (value === "true" || value === "false")) {
    return value === "true";
  }
  return value;
}
