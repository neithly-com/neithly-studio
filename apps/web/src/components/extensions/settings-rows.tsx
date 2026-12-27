import type { ReactNode } from "react";

import { cn } from "#src/lib/utils";

/**
 * Set on the card of a screen (a section, a panel): a framed list inside it drops its own border and
 * rounding and keeps the thin lines between its rows, as the settings of a project do, so that a
 * screen shows one card and not a box in a card.
 */
export const SCREEN_CARD = { "data-screen-card": "" } as const;

/**
 * The list of the settings form of an extension: framed (divided rows in a rounded border) or loose.
 * `SettingsFields` and the typed-table part of the extension screens draw their rows with it.
 */
export function SettingsList({ framed, children }: { framed?: boolean; children: ReactNode }) {
  return (
    <ul
      className={cn(
        "flex flex-col",
        framed
          ? [
              "divide-y overflow-hidden rounded-lg border",
              "in-data-[screen-card]:rounded-none in-data-[screen-card]:border-0",
            ]
          : "gap-2",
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
  return (
    <li className={cn(framed && "px-3 py-2.5 in-data-[screen-card]:px-0", className)}>
      {children}
    </li>
  );
}
