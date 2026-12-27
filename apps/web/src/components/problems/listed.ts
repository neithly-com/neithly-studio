import type { Problem } from "@repo/element-index";
import type { SaidSummary } from "@repo/schemas";

import type { Risk } from "#src/components/problems/runs-at-risk";
import type { SaidParts } from "#src/lib/ui/said";

/** A problem of a file, as the list of the top bar shows it. */
export interface ListedProblem {
  key: string;
  severity: "error" | "warning";
  said: string;
  /** The message in parts, for those written so (`partsOf`). */
  parts?: SaidParts | undefined;
  /** The node of the workflow it is in, as its card names it; else its line. */
  where?: string | undefined;
  line?: number | undefined;
  /** What mends it from the list. */
  action?: { label: string; hint?: string | undefined; disabled: boolean } | undefined;
  /** The version whose unfinished runs it puts at risk: the count is said under its text. */
  risk?: Risk | undefined;
  /** A version broken without a new one: the problem, said apart with what mends it (ADR 0022). */
  breaking?: Problem | undefined;
}

/** An error the code editor or the language server finds in a file. */
export interface CodeError {
  line: number;
  message: string;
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
  /** The pane has read its file: what it offers can be done. */
  ready: boolean;
  /** The code editor is shown: it says the errors of the file itself. */
  coded: boolean;
  /** Nothing can be written: a read-only branch, or a merge. */
  locked: boolean;
}

export const problemKey = (problem: {
  code: string;
  message?: SaidSummary["message"];
  at?: { from: number } | undefined;
}) => `${problem.code}:${problem.at?.from ?? ""}:${problem.message ?? ""}`;
