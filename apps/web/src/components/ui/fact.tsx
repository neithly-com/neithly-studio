import type { ReactNode } from "react";

import { cn } from "#src/lib/utils";

/**
 * A term and what it says, in a `<dl>` laid out as a grid of two columns: the drawers and the
 * pages of a workflow read the same way. `stacked` puts several lines of the value one under the
 * other.
 */
export function Fact({
  term,
  stacked = false,
  children,
}: {
  term: string;
  stacked?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className={cn("min-w-0", stacked && "flex flex-col gap-1")}>{children}</dd>
    </>
  );
}
