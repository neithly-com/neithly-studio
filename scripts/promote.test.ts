import { describe, expect, it } from "vitest";

import { type Checklist, checklistText, riskyStatements, verdict } from "#scripts/promote";

const run = { id: 7, status: "completed", conclusion: "success", html_url: "https://ci/7" };

const checklist: Checklist = {
  from: "a".repeat(40),
  to: "b".repeat(40),
  run,
  jobs: [
    { name: "ci", conclusion: "success" },
    { name: "e2e", conclusion: "skipped" },
  ],
  pullRequests: ["feat(web): a page (#12)"],
  migrations: [],
  revision: { before: "24", after: "24" },
  generatorChanged: false,
};

describe("verdict", () => {
  it("waits for a run that has not started or finished", () => {
    expect(verdict(undefined)).toBe("wait");
    expect(verdict({ ...run, status: "queued", conclusion: null })).toBe("wait");
    expect(verdict({ ...run, status: "in_progress", conclusion: null })).toBe("wait");
  });

  it("lets only a successful run through", () => {
    expect(verdict(run)).toBe("green");
    for (const conclusion of ["failure", "cancelled", "timed_out", "skipped", null]) {
      expect(verdict({ ...run, conclusion })).toBe("red");
    }
  });
});

describe("riskyStatements", () => {
  it("keeps what can change, lose or refuse existing rows", () => {
    const sql = `
      ALTER TABLE "a" DROP COLUMN "b";--> statement-breakpoint
      UPDATE "a" SET "c" = 1;
      ALTER TABLE "a" ALTER COLUMN "c" SET DATA TYPE text;
      ALTER TABLE "a" ADD COLUMN "d" text NOT NULL;`;
    expect(riskyStatements(sql)).toHaveLength(4);
  });

  it("leaves out what only adds", () => {
    const sql = `
      CREATE TABLE "a" ("id" text NOT NULL);
      ALTER TABLE "a" ADD COLUMN "b" text;
      ALTER TABLE "a" ADD COLUMN "c" text DEFAULT 'x' NOT NULL;
      ALTER TABLE "a" ADD CONSTRAINT "f" FOREIGN KEY ("b") REFERENCES "z"("id") ON DELETE cascade ON UPDATE no action;`;
    expect(riskyStatements(sql)).toEqual([]);
  });
});

describe("checklistText", () => {
  it("links the run and names the jobs that passed and those skipped", () => {
    const text = checklistText(checklist);
    expect(text).toContain("[run 7](https://ci/7)");
    expect(text).toContain("Passed: ci. Skipped: e2e.");
    expect(text).toContain("**Migrations**: none");
    expect(text).toContain("stays 24");
    expect(text).toContain("- feat(web): a page (#12)");
  });

  it("says which migrations touch rows, and a new revision", () => {
    const text = checklistText({
      ...checklist,
      migrations: [
        { name: "1_add", sql: 'ALTER TABLE "a" ADD COLUMN "b" text;' },
        { name: "2_drop", sql: 'DROP TABLE "a";' },
      ],
      revision: { before: "24", after: "25" },
    });
    expect(text).toContain("`1_add`: only adds");
    expect(text).toContain("`2_drop`: touches existing rows");
    expect(text).toContain("from 24 to 25");
  });
});
