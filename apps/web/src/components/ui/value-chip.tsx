import type { ReactNode } from "react";

import { cn } from "#src/lib/utils";

/**
 * A value among a closed list, as a chip: what an enum column holds in a cell, a drawer or a
 * summary (docs/dev/interface.md). It is a value, not a control: one to choose among the others is
 * a `ToggleChip`.
 */
export function ValueChip({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center rounded-md border bg-muted/50 px-2 py-0.5 font-mono text-xs",
        className,
      )}
    >
      <span className="truncate">{children}</span>
    </span>
  );
}
