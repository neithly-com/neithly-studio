import { describe, expect, it } from "vitest";

import {
  findProblems,
  handMadeTables,
  isChecked,
  readExceptions,
  readTables,
} from "#scripts/hand-made-tables";

const where = "apps/web/src/components/";
const table = `export const A = () => <table><tbody><tr><td>a</td></tr></tbody></table>;`;
const found = (entries: Record<string, string>) =>
  new Map(Object.entries(entries).map(([file, text]) => [file, handMadeTables(file, text)]));

describe("a table written by hand", () => {
  it("fails a file outside the list that writes a <table> (the mutation)", () => {
    const problems = findProblems(found({ [`${where}trial.tsx`]: table }), {});
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("trial.tsx");
    expect(problems[0]).toContain("<table>");
  });

  it("finds a th, a td and a role set by hand, and the rows of a file off the base", () => {
    expect(handMadeTables("a.tsx", `const A = () => <th />;`)).toHaveLength(1);
    expect(handMadeTables("a.tsx", `const A = () => <td>x</td>;`)).toHaveLength(1);
    expect(handMadeTables("a.tsx", `const A = () => <div role="grid" />;`)).toHaveLength(1);
    expect(handMadeTables("a.tsx", `const A = () => <div role="table" />;`)).toHaveLength(1);
    expect(handMadeTables("a.tsx", `const A = () => <tr />;`)).toHaveLength(1);
  });

  it("lets a file on the base write the rows of its frame", () => {
    const text = `import { TableFrame } from "#src/components/table/table-frame";
      const A = () => <TableFrame><thead><tr /></thead><tbody /></TableFrame>;`;
    expect(handMadeTables("a.tsx", text)).toEqual([]);
  });

  it("is not fooled by a word, nor by another role", () => {
    const text = `// a <table> in a comment
      const a = "<table>"; const B = () => <div role="list" aria-label="table" />;`;
    expect(handMadeTables("a.tsx", text)).toEqual([]);
  });

  it("leaves out the base itself, the tests and what is not a component", () => {
    expect(isChecked(`${where}table/cells.tsx`)).toBe(false);
    expect(isChecked(`${where}a.test.tsx`)).toBe(false);
    expect(isChecked(`${where}a.ts`)).toBe(false);
    expect(isChecked("packages/x/a.tsx")).toBe(false);
    expect(isChecked(`${where}a.tsx`)).toBe(true);
  });

  it("passes a listed file, and fails one that no longer holds a table or is gone or no longer", () => {
    const listed = { [`${where}old.tsx`]: "not moved yet" };
    expect(findProblems(found({ [`${where}old.tsx`]: table }), listed)).toEqual([]);
    expect(
      findProblems(found({ [`${where}old.tsx`]: "export const A = () => null;" }), listed),
    ).toEqual([expect.stringContaining("holds no table by hand any more")]);
    expect(findProblems(new Map(), listed)).toEqual([
      expect.stringContaining("is gone or no longer"),
    ]);
  });
});

describe("the console", () => {
  // It reads the whole console (about 0.3 s alone) but took 5.2 s in the merge queue, where the
  // runners are shared: the default 5 s was too close, so the limit is explicit.
  it(
    "writes no table by hand outside components/table/ but the listed files",
    { timeout: 30_000 },
    () => {
      expect(findProblems(readTables(), readExceptions())).toEqual([]);
    },
  );

  it("gives every exception a reason", () => {
    for (const [file, reason] of Object.entries(readExceptions())) {
      expect(reason.length, file).toBeGreaterThan(10);
    }
  });
});
