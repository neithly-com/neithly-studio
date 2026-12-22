import type { ReactNode } from "react";

import { useCanWrite } from "#src/lib/rights";

/** What changes something, a button or a form: not shown to a reader, whom the API would refuse. */
export function WritersOnly({ children }: { children: ReactNode }) {
  return useCanWrite() ? children : null;
}
