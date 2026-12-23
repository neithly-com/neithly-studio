import { type OutlineNode, walkOutline } from "@repo/element-index";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { createContext, use } from "react";
import { useTranslation } from "react-i18next";

import { describe } from "#src/components/organigram/outline-words";
import { saidText } from "#src/lib/ui/said";
import { cn } from "#src/lib/utils";

/** What is wrong in the code of the file, with where (the problems of the element index). */
export type NodeProblem = Parameters<typeof saidText>[0] & {
  severity: "error" | "warning";
  at?: { from: number; to: number } | undefined;
};

/** The problems of the file open, for the views to put on the part they are in (#509). */
export const ProblemsContext = createContext<readonly NodeProblem[]>([]);

/** The parts a part holds, none for one that holds no other. */
function partsIn(node: OutlineNode): OutlineNode[] | undefined {
  switch (node.kind) {
    case "if":
      return [...node.checks, ...node.whenTrue, ...node.whenFalse];
    case "switch":
      return node.cases.flatMap((one) => one.body);
    case "try":
      return [...node.try, ...node.catch, ...node.finally];
    case "for":
    case "group":
    case "transaction":
      return node.body;
    default:
      return undefined;
  }
}

/** The blocks with code of their own: a condition, a list gone over, a subject. */
const CONDITIONED = new Set(["if", "switch", "for"]);

/**
 * An icon on a part of the views for what is wrong in its code, named for a screen reader, its
 * sentence on hover: an error first, a warning else. Nothing for a part with none.
 */
export function ProblemMark({ node, className }: { node: OutlineNode; className?: string }) {
  const { t } = useTranslation("parts");
  const problems = use(ProblemsContext);
  const within = (range: { from: number; to: number }, at: { from: number; to: number }) =>
    at.from >= range.from && at.from <= range.to;
  const method = node.kind === "step" ? node.method : undefined;
  const parts = partsIn(node);
  const here = problems.filter(({ key, at }) => {
    if (!at) return false;
    if (!parts) return within(node.at, at) || (method && within(method, at));
    // What is in the parts of a block is marked on them. The block keeps what no part of it can
    // say: a problem of its condition, or that it is a transaction in another.
    const own =
      CONDITIONED.has(node.kind) ||
      (node.kind === "transaction" && key === "problem.nestedTransaction");
    return own && within(node.at, at) && !parts.some((part) => within(part.at, at));
  });
  const worst = here.find((problem) => problem.severity === "error") ?? here[0];
  // A row that may be missing is said on the condition itself, though it holds other parts: it is
  // its own code that is wrong. An error of the index comes before it.
  if ("missing" in node && node.missing && worst?.severity !== "error") {
    const text = t("missingRow.mark", { name: node.missing.name });
    return (
      <TriangleAlert
        role="img"
        aria-label={t("problem.warning", { text })}
        className={cn("size-4 flex-none text-amber-500", className)}
      >
        <title>{text}</title>
      </TriangleAlert>
    );
  }
  if (!worst) return null;
  const Icon = worst.severity === "error" ? CircleAlert : TriangleAlert;
  return (
    <Icon
      role="img"
      aria-label={t(`problem.${worst.severity}`, { text: saidText(worst) })}
      className={cn(
        "size-4 flex-none",
        worst.severity === "error" ? "text-destructive" : "text-amber-500",
        className,
      )}
    >
      <title>{saidText(worst)}</title>
    </Icon>
  );
}

/** The problems whose line under the file names the part they are on, as the organigramme does. */
const NAMED = new Set(["endless-loop", "http-no-address", "read-no-condition"]);

/** The part a problem is in, before its sentence: the innermost that holds its place. */
export function PartName({
  outline,
  problem,
}: {
  outline: { nodes: OutlineNode[] };
  problem: { code: string; at?: { from: number; to: number } | undefined };
}) {
  const { at } = problem;
  if (!at || !NAMED.has(problem.code)) return null;
  let inner: OutlineNode | undefined;
  walkOutline(outline.nodes, (node) => {
    const method = node.kind === "step" ? node.method : undefined;
    const holds = [node.at, method].some(
      (range) => range && at.from >= range.from && at.from <= range.to,
    );
    if (holds) inner = node;
  });
  if (!inner) return null;
  const { title, detail } = describe(inner);
  return (
    <>
      <TriangleAlert aria-hidden className="mr-2 inline size-4 align-[-3px] text-amber-500" />
      <span className="mr-2 font-mono text-xs text-muted-foreground">
        {inner.kind === "for" ? `${title} ${detail ?? ""}` : title}
      </span>
    </>
  );
}
