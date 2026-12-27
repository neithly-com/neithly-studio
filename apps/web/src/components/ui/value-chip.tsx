import type { ReactNode } from "react";

import { Tag } from "#src/components/ui/tag";

/**
 * A value among a closed list, as a chip: what an enum column holds in a cell, a drawer or a
 * summary (docs/dev/interface.md). It is a value, not a control: one to choose among the others is
 * a `ToggleChip`. It is a `Tag` in mono.
 */
export function ValueChip({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <Tag mono className={className}>
      {children}
    </Tag>
  );
}
