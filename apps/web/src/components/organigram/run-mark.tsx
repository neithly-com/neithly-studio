import type { OutlineNode } from "@repo/element-index";
import { CircleDashed } from "lucide-react";
import { useTranslation } from "react-i18next";

import { nodeId } from "#src/components/organigram/outline-words";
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
  if (!marks || !journaled(node)) return null;
  const mark = marks.get(nodeId(node));
  if (!mark) {
    return (
      <CircleDashed
        role="img"
        aria-label={t("run.unreached")}
        className={cn("size-4 flex-none text-muted-foreground", className)}
      />
    );
  }
  return (
    <StepStatusIcon
      status={mark.status}
      live={mark.status === "running"}
      className={cn("flex-none", className)}
    />
  );
}
