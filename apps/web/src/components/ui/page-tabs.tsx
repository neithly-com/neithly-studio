import { Tabs } from "@base-ui/react/tabs";
import type { ReactNode } from "react";

import { cn } from "#src/lib/utils";

export interface PageTab<Value extends string> {
  value: Value;
  label: string;
  /** A count after its label: « Routes 3 ». */
  count?: number | undefined;
  content: ReactNode;
}

/**
 * The row of tabs of a `Tabs.Root`, under the heading of what it divides: the arrows go from one
 * tab to the next, and a line under the chosen tab slides to the next one (at once when the viewer
 * asks for less motion), drawn in Highlight in forced colours, where the text of the tabs is all
 * one colour. Its root and its panels are its caller's.
 */
export function TabList<Value extends string>({
  label,
  tabs,
  className,
  tight = false,
}: {
  label: string;
  tabs: readonly Pick<PageTab<Value>, "value" | "label" | "count">[];
  className?: string;
  /** Narrower tabs, for a panel as small as the editor's explorer: three words in 224 px. */
  tight?: boolean;
}) {
  return (
    <Tabs.List
      aria-label={label}
      className={cn(
        "relative z-0 flex overflow-x-auto border-b",
        tight ? "gap-0" : "gap-1",
        className,
      )}
      data-scroll=""
    >
      {tabs.map((tab) => (
        <Tabs.Tab
          key={tab.value}
          value={tab.value}
          className={cn(
            tight ? "px-2.5" : "px-3",
            "relative flex shrink-0 items-center gap-1.5 py-2 text-sm whitespace-nowrap text-muted-foreground outline-none",
            "transition-colors duration-fast ease-move hover:text-foreground data-[active]:text-foreground",
            "focus-visible:inset-ring-2 focus-visible:inset-ring-ring pointer-coarse:min-h-11",
          )}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className="rounded bg-muted px-1.5 font-mono text-xs text-muted-foreground">
              {tab.count}
            </span>
          )}
        </Tabs.Tab>
      ))}
      <Tabs.Indicator className="absolute bottom-0 left-0 h-0.5 w-(--active-tab-width) translate-x-(--active-tab-left) rounded-full bg-primary transition-[translate,width] duration-base ease-move motion-reduce:transition-none forced-colors:bg-[Highlight]" />
    </Tabs.List>
  );
}

/**
 * The parts of a page, one at a time: a row of tabs under its heading, the arrows going from one
 * to the next. The chosen one is in the address of the page, so that a link, a reload or Back
 * lands on it. A line under the chosen tab slides to the next one (at once when the viewer asks
 * for less motion). Only the chosen part is drawn: what the others read waits for them.
 */
export function PageTabs<Value extends string>({
  label,
  value,
  onChange,
  tabs,
  actions,
}: {
  label: string;
  value: Value;
  onChange: (value: Value) => void;
  tabs: PageTab<Value>[];
  /** At the right of the tabs, on their line: what acts on the panel shown. */
  actions?: ReactNode;
}) {
  return (
    <Tabs.Root
      value={value}
      onValueChange={(next) => onChange(next as Value)}
      className="flex flex-col gap-5"
    >
      {actions === undefined ? (
        <TabList label={label} tabs={tabs} className="max-w-full" />
      ) : (
        <div className="flex items-center justify-between gap-2 border-b">
          <TabList label={label} tabs={tabs} className="min-w-0 border-b-0" />
          {actions}
        </div>
      )}
      {tabs.map((tab) => (
        <Tabs.Panel
          key={tab.value}
          value={tab.value}
          className="flex flex-col gap-6 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          {tab.content}
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  );
}
