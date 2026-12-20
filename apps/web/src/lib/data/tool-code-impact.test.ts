import { describe, expect, it } from "vitest";

import type { ToolCode } from "#src/api/generated/api.schemas";
import { impactOf, impactsOf } from "#src/lib/data/tool-code-impact";

const file = (path: string) => ({ path, status: "modified" as const });

describe("impactOf", () => {
  it.each([
    ["packages/workflow/src/engine.ts", "engine"],
    ["apps/api/src/admin/admin.module.ts", "admin"],
    ["apps/shop/src/admin/runs.ts", "admin"],
    ["packages/db/migrations/0003_engine.sql", "migrations"],
    ["package.json", "configuration"],
    ["turbo.json", "configuration"],
    ["tooling/typescript/base.json", "configuration"],
    ["apps/api/src/orders/order.ts", "other"],
  ])("puts %s under %s", (path, impact) => {
    expect(impactOf(path)).toBe(impact);
  });
});

describe("impactsOf", () => {
  it("counts the merged files and those in conflict together, in a fixed order", () => {
    const code: Pick<ToolCode, "files" | "conflicts"> = {
      files: { total: 3, items: [file("package.json"), file("packages/workflow/a.ts")] },
      conflicts: [
        {
          path: "packages/workflow/b.ts",
          base: "text",
          source: "text",
          target: "text",
          settles: true,
          revision: "1",
        },
      ],
    };
    expect(impactsOf(code)).toEqual([
      { impact: "engine", count: 2 },
      { impact: "configuration", count: 1 },
    ]);
  });

  it("says nothing of an update that changes nothing", () => {
    expect(impactsOf({ files: { total: 0, items: [] }, conflicts: [] })).toEqual([]);
  });
});
