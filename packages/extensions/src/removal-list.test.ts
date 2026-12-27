import { describe, expect, it } from "vitest";

import { closedRows, type LockedRemovalList, removalListSchema } from "./removal-list";

const DOCUMENT = JSON.stringify({
  scoped: true,
  roles: [
    { id: "r_manager", name: "Manager" },
    { id: "r_user", name: "User" },
  ],
  rules: {
    clients: { r_manager: { read: "granted", update: "denied" }, r_user: { read: "granted" } },
    orders: { r_manager: { delete: "granted" } },
  },
});

const list = (more: Partial<LockedRemovalList> = {}): LockedRemovalList => ({
  document: "permissions.json",
  path: "rules.*.*.*",
  when: [
    { path: "scoped", equals: true },
    { path: "$", equals: "granted" },
  ],
  columns: [
    { title: { en: "Table" }, capture: 1 },
    {
      title: { en: "Role" },
      capture: 2,
      lookup: { path: "roles", match: "id", show: "name" },
    },
    { title: { en: "Right" }, capture: 3 },
    { title: { en: "Effect" }, text: { en: "closed", fr: "fermé" } },
  ],
  ...more,
});

describe("the table of what a removal closes (ADR 0091, mockup 9a)", () => {
  it("gives a row per match whose conditions hold, ids read as names", () => {
    expect(closedRows(list(), DOCUMENT)).toEqual([
      ["clients", "Manager", "read", { en: "closed", fr: "fermé" }],
      ["clients", "User", "read", { en: "closed", fr: "fermé" }],
      ["orders", "Manager", "delete", { en: "closed", fr: "fermé" }],
    ]);
  });

  it("gives no row when a condition on the document fails", () => {
    const off = JSON.stringify({ ...JSON.parse(DOCUMENT), scoped: false });
    expect(closedRows(list(), off)).toEqual([]);
  });

  it("keeps an id no list names, and reads nothing from what is not JSON", () => {
    const unknown = JSON.stringify({
      scoped: true,
      roles: [],
      rules: { a: { r_x: { read: "granted" } } },
    });
    expect(closedRows(list(), unknown)[0]![1]).toBe("r_x");
    expect(closedRows(list(), "{not json")).toEqual([]);
  });

  it("stops at 200 rows", () => {
    const many = {
      scoped: true,
      rules: Object.fromEntries(
        Array.from({ length: 300 }, (_, i) => [`t${i}`, { r: { read: "granted" } }]),
      ),
    };
    expect(closedRows(list(), JSON.stringify(many))).toHaveLength(200);
  });

  it("refuses a path that goes deeper than five levels or holds a symbol", () => {
    const base = { document: "a.json", columns: [{ title: "T", text: "x" }] };
    expect(removalListSchema.safeParse({ ...base, path: "a.b.c.d.e.f" }).success).toBe(false);
    expect(removalListSchema.safeParse({ ...base, path: "a.../x" }).success).toBe(false);
    expect(removalListSchema.safeParse({ ...base, path: "rules.*.*" }).success).toBe(true);
    expect(removalListSchema.safeParse({ ...base, document: "../a.json", path: "a" }).success).toBe(
      false,
    );
  });
});
