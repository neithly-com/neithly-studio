import type { OutlineNode } from "@repo/element-index";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { createContext, use } from "react";
import { useTranslation } from "react-i18next";

import { saidText } from "#src/lib/ui/said";
import { cn } from "#src/lib/utils";

/** What is wrong in the code of the file, with where (the problems of the element index). */
export type NodeProblem = Parameters<typeof saidText>[0] & {
  severity: "error" | "warning";
  at?: { from: number; to: number } | undefined;
};

/** The problems of the file open, for the views to put on the part they are in (#509). */
export const ProblemsContext = createContext<readonly NodeProblem[]>([]);

/** A part that holds other parts is not marked for what is in them: its parts are. */
const HOLDS = new Set(["if", "switch", "try", "group", "transaction", "for"]);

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
  const here = problems.filter(({ key, at }) => {
    if (!at) return false;
    if (!HOLDS.has(node.kind)) return within(node.at, at) || (method && within(method, at));
    // A transaction in another is itself what is wrong: no part in it can say so.
    return (
      node.kind === "transaction" &&
      key === "problem.nestedTransaction" &&
      within(node.at, at) &&
      !node.body.some((part) => within(part.at, at))
    );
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
