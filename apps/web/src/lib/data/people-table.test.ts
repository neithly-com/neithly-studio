import { describe, expect, it } from "vitest";

import { findsPeople } from "./people-table";

const failed = { data: undefined, isError: true };
const answered = (...revisions: (number | null)[]) => ({
  data: { applications: revisions.map((revision) => ({ revision })) },
  isPending: false,
});

describe("where the people of the test mode are", () => {
  it.each([
    ["the tables were read", { data: {}, isError: false }, answered(30), "found"],
    ["the project is older and its tables are unread", failed, answered(27, 29), "found"],
    ["it says which table, unread", failed, answered(30), "unread"],
    ["one of its applications does", failed, answered(27, 30), "unread"],
    ["it does not answer", failed, answered(null), "unread"],
    ["it has no application", failed, answered(), "unread"],
    ["its state is unread too", failed, { data: undefined, isPending: false }, "unread"],
    ["its state is still asked", failed, { data: undefined, isPending: true }, "waiting"],
    ["its tables are still read", { data: undefined, isError: false }, answered(27), "waiting"],
  ] as const)("when %s", (_, tables, health, found) => {
    expect(findsPeople(tables, health)).toBe(found);
  });
});
