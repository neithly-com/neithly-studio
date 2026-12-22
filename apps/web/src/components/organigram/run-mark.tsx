import type { OutlineNode } from "@repo/element-index";
import { CircleDashed } from "lucide-react";
import { useTranslation } from "react-i18next";

import { nodeId } from "#src/components/organigram/outline-words";
import { ProblemMark } from "#src/components/organigram/problem-mark";
import { journaled, type RunMark } from "#src/components/run/run-marks";
import { StepStatusIcon } from "#src/components/status";
import { cn } from "#src/lib/utils";

/** A run laid on the views (#559): where it is at each part, by the key of the views. */
export type RunMarks = ReadonlyMap<string, RunMark>;

/**
 * Where the run is at a part: the icon of the status of its step, named for a screen reader, or a
 * dashed circle for a part it has not reached (yet). Nothing for a part the journal keeps no row
 * for (a condition, code), or where no run is laid.
 */
export function PartMark({
  node,
  marks,
  className = "ml-auto",
}: {
  node: OutlineNode;
  marks: RunMarks | undefined;
  className?: string;
}) {
  const { t } = useTranslation("parts");
  const run = marks && journaled(node) ? marks.get(nodeId(node)) : undefined;
  const marked = marks && journaled(node);
  // A transaction that failed kept none of the writes of its steps (ADR 0062): the word says so.
  const rolledBack = node.kind === "transaction" && run?.status === "failed";
  return (
    <>
      <ProblemMark node={node} className={marked ? undefined : className} />
      {!marked ? null : !run ? (
        <CircleDashed
          role="img"
          aria-label={t("run.unreached")}
          className={cn("size-4 flex-none text-muted-foreground", className)}
        />
      ) : rolledBack ? (
        <span className={cn("flex flex-none items-center gap-2", className)}>
          <span className="text-[11.5px] text-destructive">{t("run.rolledBack")}</span>
          <StepStatusIcon status={run.status} className="flex-none" />
        </span>
      ) : (
        <StepStatusIcon
          status={run.status}
          live={run.status === "running"}
          className={cn("flex-none", className)}
        />
      )}
    </>
  );
}
