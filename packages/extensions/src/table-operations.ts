import { emptiedColumnProblems } from "./emptied-columns";
import type { PlanOperation } from "./plan";
import { tableNeedsOf } from "./table-needs";

/**
 * What the files of an extension ask of the tables of a project, as operations of its plan (ADR
 * 0100): the types it brings, then the columns it asks of the people. What is wrong is added to
 * `problems`.
 */
export function tableOperations(
  files: Readonly<Record<string, string>>,
  problems: string[],
): PlanOperation[] {
  for (const [file, text] of Object.entries(files)) {
    if (file.endsWith(".table.ts")) problems.push(...emptiedColumnProblems(file, text));
  }
  const needs = tableNeedsOf(files);
  problems.push(...needs.problems);
  return [
    ...needs.types.map((type) => ({ op: "type" as const, ...type })),
    ...needs.users.map((asked) => ({ op: "people" as const, ...asked })),
  ];
}
