import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import {
  type Checklist,
  checkProject,
  checklistText,
  gatePassed,
  pushOrTakeBack,
  STAGING_WORKFLOWS,
  statementsToRead,
  titleOfMerge,
  verdict,
} from "#scripts/promote";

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
  checkProject: "not needed",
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

describe("gatePassed", () => {
  const gate = { name: "gate", conclusion: "success" };

  it("lets a run through whose promotion alone failed", () => {
    expect(gatePassed([gate, { name: "promote", conclusion: "failure" }])).toBe(true);
  });

  it("refuses a run whose gate failed, was cancelled or never ran", () => {
    expect(gatePassed([{ ...gate, conclusion: "failure" }])).toBe(false);
    expect(gatePassed([{ ...gate, conclusion: "cancelled" }])).toBe(false);
    expect(gatePassed([{ name: "ci", conclusion: "success" }])).toBe(false);
  });
});

describe("the workflows started on staging", () => {
  // A push made by a workflow starts none of them: one left out would stop following staging.
  // A pull request with no filter is started by a push too: that of the release comes from staging.
  it("are all those that a push to staging starts, and each can be started by name", () => {
    const folder = new URL("../.github/workflows/", import.meta.url);
    const read = (file: string) => readFileSync(new URL(file, folder), "utf8");
    const onStaging = readdirSync(folder).filter(
      (file) =>
        /\n {2}push:\n {4}branches: \[[^\]]*\bstaging\b/.test(read(file)) ||
        /\n {2}pull_request:\n(?! {4})/.test(read(file)),
    );

    expect(onStaging.toSorted()).toEqual(STAGING_WORKFLOWS.toSorted());
    for (const file of STAGING_WORKFLOWS) expect(read(file)).toContain("\n  workflow_dispatch:");
  });
});

describe("statementsToRead", () => {
  it("keeps what can change, lose or refuse existing rows", () => {
    const sql = `
      ALTER TABLE "a" DROP COLUMN "b";--> statement-breakpoint
      UPDATE "a" SET "c" = 1;
      ALTER TABLE "a" ALTER COLUMN "c" SET DATA TYPE text;
      ALTER TABLE "a" ADD COLUMN "d" text NOT NULL;
      CREATE UNIQUE INDEX "i" ON "a" ("c");
      ALTER TABLE "a" ADD CONSTRAINT "u" UNIQUE ("c");
      ALTER TABLE "a" ADD CONSTRAINT "k" CHECK ("c" > 0);
      ALTER TABLE "a" ALTER COLUMN "c" TYPE bigint;`;
    expect(statementsToRead(sql)).toHaveLength(8);
  });

  it("leaves out what only adds", () => {
    const sql = `
      CREATE TABLE "a" ("id" text NOT NULL);
      CREATE INDEX "i" ON "a" ("id");
      ALTER TABLE "a" ALTER COLUMN "b" DROP NOT NULL;
      ALTER TABLE "a" ADD COLUMN "b" text;
      ALTER TABLE "a" ADD COLUMN "c" text DEFAULT 'x' NOT NULL;
      ALTER TABLE "a" ADD CONSTRAINT "f" FOREIGN KEY ("b") REFERENCES "z"("id") ON DELETE cascade ON UPDATE no action;`;
    expect(statementsToRead(sql)).toEqual([]);
  });
});

describe("statementsToRead, on what looks like an addition", () => {
  it("shows a statement with several actions", () => {
    const sql = `ALTER TABLE "a" ADD COLUMN "b" text, DROP COLUMN "c";`;
    expect(statementsToRead(sql)).toHaveLength(1);
  });

  it("shows a foreign key on a column the migration did not add", () => {
    const sql = `
      ALTER TABLE "a" ADD COLUMN "b" text;
      ALTER TABLE "a" ADD CONSTRAINT "f" FOREIGN KEY ("b","old") REFERENCES "z"("id","x");
      ALTER TABLE "old" ADD CONSTRAINT "g" FOREIGN KEY ("b") REFERENCES "z"("id");`;
    expect(statementsToRead(sql)).toHaveLength(2);
  });

  it("shows a foreign key on a new column whose default fills the rows there", () => {
    const sql = `
      ALTER TABLE "a" ADD COLUMN "b" text DEFAULT 'x';
      ALTER TABLE "a" ADD CONSTRAINT "f" FOREIGN KEY ("b") REFERENCES "z"("id");`;
    expect(statementsToRead(sql)).toHaveLength(1);
  });

  it("leaves out the foreign keys of a table the migration creates", () => {
    const sql = `
      CREATE TABLE "wf"."a" ("x" text, "y" numeric(10, 2) DEFAULT 1, CONSTRAINT "u" UNIQUE("x","y"));
      ALTER TABLE "wf"."a" ADD CONSTRAINT "f" FOREIGN KEY ("x","y") REFERENCES "z"("id","n");
      ALTER TABLE "wf"."a" ADD COLUMN "d" numeric(10, 2) DEFAULT 'a,b';`;
    expect(statementsToRead(sql)).toEqual([]);
  });
});

describe("pushOrTakeBack", () => {
  const link = "https://ci/comment/1";
  const refused = () => {
    throw new Error("push refused");
  };

  it("keeps the checklist of a push that passed", () => {
    const takeBack = vi.fn();
    pushOrTakeBack(() => {}, takeBack, link);
    expect(takeBack).not.toHaveBeenCalled();
  });

  it("takes the checklist back when the push fails", () => {
    const takeBack = vi.fn();
    expect(() => pushOrTakeBack(refused, takeBack, link)).toThrow("push refused");
    expect(takeBack).toHaveBeenCalledOnce();
  });

  it("keeps the error of the push, and says which comment to delete, when that fails too", () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => said.mockRestore());
    const takeBack = () => {
      throw new Error("delete refused");
    };
    expect(() => pushOrTakeBack(refused, takeBack, link)).toThrow("push refused");
    expect(said).toHaveBeenCalledWith(expect.stringContaining(link));
  });
});

describe("titleOfMerge", () => {
  it("takes the title of the pull request, or the subject of another commit", () => {
    expect(titleOfMerge("Merge pull request #12 from a/b", "feat: a page\n\nMore")).toBe(
      "feat: a page (#12)",
    );
    expect(titleOfMerge("fix: a typo", "")).toBe("fix: a typo");
  });

  it("keeps the subject of a merge that has no title, and of a title with no merge", () => {
    expect(titleOfMerge("Merge pull request #12 from a/b", "")).toBe(
      "Merge pull request #12 from a/b",
    );
    expect(titleOfMerge("fix: a typo", "a title")).toBe("fix: a typo");
  });
});

describe("checkProject", () => {
  const passed = { name: "check-project (1)", conclusion: "success" };

  it("is asked only when the generator changed", () => {
    expect(checkProject(false, [], false)).toBe("not needed");
    expect(checkProject(true, [], false)).toBe("missing");
  });

  it("is known from every part of the job in the CI, or said by hand", () => {
    expect(checkProject(true, [passed], false)).toBe("passed in CI");
    const skipped = { name: "check-project (2)", conclusion: "skipped" };
    expect(checkProject(true, [passed, skipped], false)).toBe("missing");
    expect(checkProject(true, [], true)).toBe("passed by hand");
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
    expect(text).toContain("`2_drop`: can touch existing rows");
    expect(text).toContain("from 24 to 25");
  });
});
