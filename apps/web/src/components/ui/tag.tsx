import type { ComponentProps, ComponentType, ReactNode, SVGProps } from "react";

import { CutText } from "#src/components/ui/cut-text";
import { cn } from "#src/lib/utils";

const TONES = {
  neutral: "bg-muted/50 text-muted-foreground",
  info: "border-status-running/65 bg-status-running/10 text-status-running",
  success: "border-status-completed/65 bg-status-completed/10 text-status-completed",
  warning: "border-status-waiting/65 bg-status-waiting/10 text-status-waiting",
  danger: "border-status-failed/65 bg-status-failed/10 text-status-failed",
  primary: "border-primary/60 bg-primary/10 font-medium text-primary",
  production: "border-production/65 bg-production/10 text-production",
} as const;

export type TagTone = keyof typeof TONES;

/**
 * A short label that is read, never pressed: a version, a state, a path, an enum value
 * (docs/dev/interface.md, "Validated forms"). One height (a text line and its border), one radius,
 * one text size: `tone` says the state, `mono` is for what comes from the code, `icon` is drawn at
 * 12 px. Something pressed is never a `Tag` (a choice is a `ToggleChip`). A text longer than its
 * room is cut, its whole value kept in the native `title` (`CutText`). `className` is for placement
 * only (margin, `shrink-0`), never for the form. The other props of a `span` pass on, so that a
 * `Tooltip` can wrap it (it hands its trigger's props to its child).
 */
export function Tag({
  tone = "neutral",
  palette,
  mono = false,
  icon: Icon,
  clamp = false,
  noTitle = false,
  className,
  children,
  ...rest
}: Omit<ComponentProps<"span">, "title" | "children" | "className"> & {
  tone?: TagTone;
  /**
   * A colour that is not a state: the one of an extension among those of a project (`tagColorOf`).
   * It stands for the tone, on a border that does not show, so that the Tag keeps its one height.
   */
  palette?: { tint: string; text: string };
  /** What comes from the code (a version, a path, an identifier, an enum value). */
  mono?: boolean;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /**
   * For a Tag in a column that must not widen: the text is cut to one line anywhere, with no
   * ellipsis. `truncate` cannot wrap, so its minimum width would grow the column and scroll the
   * table (#2196).
   */
  clamp?: boolean;
  /**
   * A `Tooltip` already holds the text, so the native `title` is not set: both would show on
   * hover. Pass it only where a `Tooltip` wraps the Tag.
   */
  noTitle?: boolean;
  /** Placement (margin, `shrink-0`), not the form. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      {...rest}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 align-middle text-xs leading-5",
        mono && "font-mono",
        palette ? ["border-transparent font-medium", palette.tint, palette.text] : TONES[tone],
        className,
      )}
    >
      {Icon && <Icon aria-hidden className="size-3 shrink-0" />}
      <CutText
        title={typeof children === "string" && !noTitle ? children : undefined}
        className={clamp ? "line-clamp-1 min-w-0 break-all" : "min-w-0 truncate"}
      >
        {children}
      </CutText>
    </span>
  );
}
