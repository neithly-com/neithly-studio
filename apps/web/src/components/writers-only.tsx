import type { ReactNode } from "react";

import { useCanWrite, useIsAdmin } from "#src/lib/rights";

/** What changes something, a button or a form: not shown to a reader, whom the API would refuse. */
export function WritersOnly({ children }: { children: ReactNode }) {
  return useCanWrite() ? children : null;
}

/** What only an admin does: not shown to the others, whom the API would refuse. */
export function AdminsOnly({ children }: { children: ReactNode }) {
  return useIsAdmin() ? children : null;
}
