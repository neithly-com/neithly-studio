import { describe, expect, it } from "vitest";

import { tableInMessage } from "#src/components/organigram/outline-words";

describe("the table named in the message of a route", () => {
  it("is the table, not the export of the code that holds it (scenario 01, point 21)", () => {
    expect(tableInMessage("ateliersTable")).toBe("ateliers");
    expect(tableInMessage("orders")).toBe("orders");
    // Nothing left of the name: the export stays.
    expect(tableInMessage("Table")).toBe("Table");
  });
});
