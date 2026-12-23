import type { SaidSummary } from "@repo/schemas";

/** A problem of a file, as the list of the top bar shows it. */
export interface ListedProblem {
  key: string;
  severity: "error" | "warning";
  said: string;
  /** The node of the workflow it is in, as its card names it; else its line. */
  where?: string | undefined;
  line?: number | undefined;
  /** What mends it from the list. */
  action?: { label: string; hint?: string | undefined; disabled: boolean } | undefined;
}

/** What the pane of the open file does for one of its problems, by its key. */
export interface ProblemHandlers {
  go: (key: string) => void;
  run: (key: string) => void;
}

/** The problems of the open file, live, as its pane has them. */
export interface OpenProblems extends ProblemHandlers {
  path: string;
  list: ListedProblem[];
}

export const problemKey = (problem: {
  code: string;
  message?: SaidSummary["message"];
  at?: { from: number } | undefined;
}) => `${problem.code}:${problem.at?.from ?? ""}:${problem.message ?? ""}`;
