import type { PlaceColor } from "@repo/schemas";
import { type LucideIcon, TriangleAlert } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";

import { MethodPill } from "#src/components/routes";
import { Summary } from "#src/components/ui/disclosure";
import { Tooltip } from "#src/components/ui/tooltip";
import { PLACE_COLOR } from "#src/lib/ui/appearance";
import { cn } from "#src/lib/utils";

/** One line of a group: a table, a route, a file… */
export type FoldItem = {
  key: string;
  name: string;
  /** Read as code (a name, a path), or as words. */
  code?: boolean;
  /** What to know of it, in a few words under the name. */
  note?: ReactNode;
  /** Said before the name, for the lines of `FoldLines` (a fact, not a member of a group). */
  icon?: LucideIcon;
  /** Said over the line: where it is written. */
  origin?: string;
  /** Something to look at: its group says so in its heading, folded or not. */
  alert?: boolean;
  /** Said before the name in a lighter colour (`/api`). */
  prefix?: string;
  /** An HTTP method, drawn as the routes of the console draw it, before the name. */
  method?: string;
  /** A short tag at the right of the line, before what ends it ("Starts by itself"). */
  tag?: string;
  /** A class that colours the name (a file added, changed or removed). */
  tone?: string;
  /** What ends the line: a control, or a value. It names itself by `nameId`, the id of the name,
   *  and may be described by the note, whose id is `noteOf(nameId)`. */
  end?: (nameId: string) => ReactNode;
  /** What the line opens under itself: its fields, once its control asks for them. */
  below?: ReactNode;
  /** Makes the line a choice, for a list that has a pane beside it (the tab of an extension). */
  onSelect?: () => void;
  /** The line whose pane is shown. */
  selected?: boolean;
};

export const noteOf = (nameId: string) => `${nameId}-note`;

/** The lines of one kind, under one heading. */
export type FoldGroup = {
  id: string;
  label: string;
  icon: LucideIcon;
  /** The colour of its icon, from the palette of the console. */
  color: PlaceColor;
  /** Folded, whatever the rest: what is only there to be looked up (the files), not counted in the total. */
  folded?: boolean;
  /** Said in place of the number of its lines, when they are not what is counted ("3/5", "1,204 rows"). */
  count?: string;
  /** Said once under its lines, for all of them. */
  foot?: ReactNode;
  items: readonly FoldItem[];
};

/** Up to this many lines in all, every group is open; past it, one at a time so that nothing scrolls. */
export const ALL_OPEN_UP_TO = 6;

/** How many lines the groups hold, those that stay folded left out. */
export const linesOf = (groups: readonly Pick<FoldGroup, "folded" | "items">[]) =>
  groups.reduce((sum, group) => sum + (group.folded === true ? 0 : group.items.length), 0);

const alertsOf = (group: FoldGroup) => group.items.filter((item) => item.alert).length;

/**
 * Two or three facts to read before an action, as plain lines in one frame: an icon, what it is
 * with a few words under it, and at the right what becomes of it ("Removed", "Kept"). Several things
 * to read go in a `FoldList` instead; one alone is a sentence with no frame.
 */
export function FoldLines({ items }: { items: readonly FoldItem[] }) {
  return (
    <ul className="flex flex-col rounded-lg border">
      {items.map((item) => (
        <FoldRow key={item.key} item={item} flat />
      ))}
    </ul>
  );
}

/**
 * Several things to read before an action, by kind: a heading with its icon, its count and a
 * chevron, and its lines under it. What an extension brings, what a removal takes away, what a merge
 * must settle first: one list, with no coloured block. A short list has every group open; a long one
 * has the first open and the others folded, one open at a time (the `name` of the `<details>` does
 * it, with no script). A group with no line is not shown.
 */
export function FoldList({ groups }: { groups: readonly FoldGroup[] }) {
  const { t } = useTranslation("common");
  const name = useId();
  const shown = groups.filter((group) => group.items.length > 0);
  const together = linesOf(shown) <= ALL_OPEN_UP_TO;
  // The one open when not all are: the one whose line is chosen, else the first with something to
  // look at, else the first not folded.
  const found = [
    shown.findIndex((group) => group.items.some((item) => item.selected)),
    shown.findIndex((group) => group.folded !== true && alertsOf(group) > 0),
    shown.findIndex((group) => group.folded !== true),
  ].find((index) => index >= 0);
  const firstOpen = found ?? 0;
  return (
    <ul className="flex flex-col gap-2">
      {shown.map((group, index) => {
        const alerts = alertsOf(group);
        return (
          <li key={group.id}>
            <details
              className="group rounded-lg border"
              open={group.folded !== true && (together || index === firstOpen)}
              {...(together || group.folded ? {} : { name })}
            >
              <Summary className="items-center px-3 py-2 text-sm">
                <group.icon
                  aria-hidden
                  className={cn("size-4 shrink-0", PLACE_COLOR[group.color].text)}
                />
                <span className="font-medium">{group.label}</span>
                {alerts > 0 && (
                  <span
                    className="ml-auto flex items-center gap-1 text-status-waiting tabular-nums"
                    aria-label={t("toLookAt", { count: alerts })}
                  >
                    <TriangleAlert aria-hidden className="size-3.5" />
                    {alerts}
                  </span>
                )}
                <span
                  className={cn("text-muted-foreground tabular-nums", alerts === 0 && "ml-auto")}
                >
                  {group.count ?? group.items.length}
                </span>
              </Summary>
              <ul className="flex flex-col border-t">
                {group.items.map((item) => (
                  <FoldRow key={item.key} item={item} />
                ))}
                {group.foot !== undefined && (
                  <li className="py-2 pr-3 pl-9 text-xs text-muted-foreground">{group.foot}</li>
                )}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

function FoldRow({ item, flat = false }: { item: FoldItem; flat?: boolean }) {
  const name = useId();
  return (
    <li
      className={cn(
        "border-b py-2 pr-3 last:border-b-0",
        flat ? "pl-3" : "pl-9",
        item.onSelect !== undefined && "relative cursor-pointer hover:bg-muted/50",
        item.selected && "bg-muted/60 shadow-[inset_2px_0_var(--primary)]",
      )}
    >
      <Tooltip content={item.origin}>
        <div className="flex min-w-0 items-center gap-2.5">
          {item.icon !== undefined && (
            <item.icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <span id={name} className="flex min-w-0 items-center gap-2">
              {item.method !== undefined && <MethodPill method={item.method} />}
              <span className={cn("text-sm", item.code && "truncate font-mono text-xs", item.tone)}>
                {item.prefix !== undefined && (
                  <span className="text-muted-foreground">{item.prefix}</span>
                )}
                {item.onSelect === undefined ? (
                  item.name
                ) : (
                  <button
                    type="button"
                    aria-current={item.selected ? "true" : undefined}
                    className="text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                    onClick={item.onSelect}
                  >
                    {item.name}
                  </button>
                )}
              </span>
              {/* A tag says it already, in the same colour, and a control is what answers it. */}
              {item.alert && item.tag === undefined && item.end === undefined && (
                <TriangleAlert aria-hidden className="size-3.5 shrink-0 text-status-waiting" />
              )}
            </span>
            {item.note !== undefined && (
              <span id={noteOf(name)} className="text-xs text-muted-foreground">
                {item.note}
              </span>
            )}
          </div>
          {item.tag !== undefined && (
            <span
              className={cn(
                "shrink-0 text-xs text-muted-foreground",
                // A line of `FoldLines` says what becomes of it in plain words, a group's in a pill.
                !flat && "rounded-full border px-2 leading-5",
                item.alert && "border-status-waiting/40 text-status-waiting",
              )}
            >
              {item.tag}
            </span>
          )}
          {item.end?.(name)}
        </div>
      </Tooltip>
      {item.below}
    </li>
  );
}
