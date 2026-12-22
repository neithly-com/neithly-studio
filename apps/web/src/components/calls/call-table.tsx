import { cn } from "#src/lib/utils";

/** The cells of the tables of the calls, as the rows of the console sit. */
export const CELL = "px-4 py-2 text-left align-baseline";
export const HEAD = "px-4 py-2 text-left text-xs font-medium text-muted-foreground";
export const NUMBER = cn(CELL, "text-right font-mono tabular-nums");
