import { describe, expect, it } from "vitest";

import { readDecision, readDecisions } from "./decisions";

describe("decisions", () => {
  it("reads the number, title and status of a record", () => {
    expect(
      readDecision("0099-x.md", "# 0099. A title\n\nDate: 1 May. Status: accepted.\n"),
    ).toEqual({
      file: "0099-x.md",
      number: "0099",
      title: "A title",
      status: "accepted.",
    });
  });

  it("gives each record in the directory the number of its file", () => {
    const records = readDecisions();
    expect(records.length).toBeGreaterThan(10);
    for (const record of records) expect(record.file.startsWith(record.number)).toBe(true);
  });
});
