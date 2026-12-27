import { Link, type LinkProps } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

import type { Tone } from "#src/components/project-status";
import { Button, buttonVariants } from "#src/components/ui/button";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

/** What a row offers to do, at its right: press it, or go where it is done. */
export interface LineAction {
  label: string;
  onPress?: () => void;
  link?: LinkProps;
  disabled?: boolean;
}

// A failure is red, a warning amber, a healthy state green; what has not run, or is only worth
// knowing, is a hollow circle.
const DOT: Record<Tone, string> = {
  danger: "bg-status-failed",
  warning: "bg-status-waiting",
  ok: "bg-status-completed",
  neutral: "border border-muted-foreground",
};

/** Where a row goes: what is wrong first, then what is to watch, what is quiet, what is well. */
const RANK: Record<Tone, number> = { danger: 0, warning: 1, neutral: 2, ok: 3 };
export const placeOf = (tone: Tone, order: number) => RANK[tone] * 100 + order;

/** The state of a row, in front of its name; what runs turns instead. */
export function LineDot({ tone, running = false }: { tone: Tone; running?: boolean }) {
  return running ? (
    <LoaderCircle aria-hidden className="mt-0.5 size-3.5 shrink-0 animate-spin" />
  ) : (
    <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[tone])} />
  );
}

/** What a row says: its name, and one line of detail. */
export function LineText({ title, detail }: { title: string; detail?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-sm font-medium">{title}</span>
      {detail !== undefined && <span className="text-muted-foreground">{detail}</span>}
    </span>
  );
}

/** The part of a row that says its state: what a press on it does, if anything, is up to its caller. */
export const LINE_BODY =
  "flex min-w-0 flex-1 items-start gap-2 rounded-md px-2 py-1.5 text-left pointer-coarse:py-2.5";

/** The button of a row, for the people who may write: what the row says is wrong, put right. */
export function LineButton({ action, onLink }: { action: LineAction; onLink?: () => void }) {
  const canWrite = useCanWrite();
  if (!canWrite) return null;
  const className = "mt-0.5 mr-1 shrink-0";
  return action.link ? (
    <Link
      {...action.link}
      className={cn(
        buttonVariants({ variant: "outline", size: "sm" }),
        "h-6 px-2 text-xs",
        className,
      )}
      onClick={onLink}
    >
      {action.label}
    </Link>
  ) : (
    <Button
      variant="outline"
      size="sm"
      className={cn("h-6 px-2 text-xs", className)}
      disabled={action.disabled}
      onClick={action.onPress}
    >
      {action.label}
    </Button>
  );
}
