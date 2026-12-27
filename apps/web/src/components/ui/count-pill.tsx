import type { ReactNode } from "react";

import { cn } from "#src/lib/utils";

/** A count beside a label: « Routes 3 ». The tabs of a page and the sidebar draw it the same. */
export function CountPill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "rounded bg-muted px-1.5 font-mono text-xs text-muted-foreground normal-case",
        className,
      )}
    >
      {children}
    </span>
  );
}
