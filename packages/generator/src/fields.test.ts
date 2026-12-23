import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { fieldSchema } from "./fields";

/** The schema the generator writes for a moment, as the generated API runs it. */
const schemaOf = (place: Parameters<typeof fieldSchema>[1]) =>
  runInNewContext(fieldSchema({ type: "datetime" }, place), { z }) as z.ZodType;

describe("a moment in a generated API", () => {
  // `…T10:00:00+01:00` is a caller in Paris writing the same instant as `…T09:00:00Z` (#1340).
  it.each(["body", "url", "workflow"] as const)(
    "is read with an offset or in UTC, in a %s",
    (place) => {
      const schema = schemaOf(place);
      expect(schema.safeParse("2026-12-23T09:00:00Z").success).toBe(true);
      expect(schema.safeParse("2026-12-23T10:00:00+01:00").success).toBe(true);
    },
  );

  it("is still refused when it is no moment, or has no time zone", () => {
    const schema = schemaOf("body");
    expect(schema.safeParse("2026-12-23").success).toBe(false);
    expect(schema.safeParse("2026-12-23T10:00:00").success).toBe(false);
    expect(schema.safeParse("not a date").success).toBe(false);
  });

  it("is the same instant in a workflow, whichever way it is written", () => {
    const schema = schemaOf("workflow");
    const utc = schema.parse("2026-12-23T09:00:00Z") as Date;
    const paris = schema.parse("2026-12-23T10:00:00+01:00") as Date;
    expect(paris.getTime()).toBe(utc.getTime());
  });
});
