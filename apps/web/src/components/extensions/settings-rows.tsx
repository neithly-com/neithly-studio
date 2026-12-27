import type { ReactNode } from "react";

import { cn } from "#src/lib/utils";

/**
 * The list of the settings form of an extension: framed (divided rows in a rounded border) or loose.
 * `SettingsFields` and the typed-table part of the extension screens draw their rows with it.
 */
export function SettingsList({ framed, children }: { framed?: boolean; children: ReactNode }) {
  return (
    <ul
      className={cn(
        "flex flex-col",
        framed ? "divide-y overflow-hidden rounded-lg border" : "gap-2",
      )}
    >
      {children}
    </ul>
  );
}

/** One row of a `SettingsList`; a framed row is padded, and `className` lays out its content. */
export function SettingsRow({
  framed,
  className,
  children,
}: {
  framed?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return <li className={cn(framed && "px-3 py-2.5", className)}>{children}</li>;
}
