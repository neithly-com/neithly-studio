import { ChevronRight } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";

import { Tooltip } from "#src/components/ui/tooltip";
import { setPreferences, usePreference } from "#src/lib/preferences";
import { cn } from "#src/lib/utils";

// A group of parameters in the drawer of a part (« champs gardés », « entrées », « filtre »):
// its title folds it, and what was chosen is kept for every part, in this browser, as the group
// it is (ST-8). The body stays in the page while it is folded, `hidden`, so that what was typed in
// it and the focus it holds are not lost.

/** Whether a group is open, and the way to flip it: groups are open until folded. */
export function useGroupOpen(group: string) {
  const closed = usePreference((preferences) => preferences.closedGroups);
  const open = !closed.includes(group);
  return [
    open,
    () =>
      setPreferences({
        closedGroups: open ? [...closed, group] : closed.filter((each) => each !== group),
      }),
  ] as const;
}

/** The heading of a group: its title is the button that folds it, its action stays beside it. */
export function GroupHeading({
  id,
  open,
  onToggle,
  action,
  children,
}: {
  /** The id its body carries, with `-body` after it. */
  id: string;
  open: boolean;
  onToggle: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation("parts");
  return (
    // A line above each group: the drawer goes from one to the next with a break, not straight
    // from « Champs gardés » to « Essais » (feedback p. 16).
    <div className="flex min-h-6 items-center justify-between gap-2 border-t pt-3">
      <h3 id={`${id}-title`} className="min-w-0 text-xs font-medium text-muted-foreground">
        <Tooltip content={open ? t("group.fold") : t("group.unfold")}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-body`}
            onClick={onToggle}
            className="group flex min-h-6 max-w-full items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
          >
            <ChevronRight
              aria-hidden
              className={cn(
                "size-3.5 shrink-0 transition-transform duration-fast",
                open && "rotate-90",
              )}
            />
            <span className="truncate">{children}</span>
          </button>
        </Tooltip>
      </h3>
      {action}
    </div>
  );
}

/** What a group holds, hidden while it is folded. */
export function GroupBody({
  id,
  open,
  children,
}: {
  id: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <div id={`${id}-body`} hidden={!open} className="flex flex-col gap-2">
      {children}
    </div>
  );
}

/**
 * A group of parameters with nothing but its fields: its heading, and its body under it. `open`
 * holds it open whatever was chosen: the drawer was opened on a field of it.
 */
export function ParameterGroup({
  group,
  title,
  open: held = false,
  children,
}: {
  /** What its folding is kept as. */
  group: string;
  title: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [open, toggle] = useGroupOpen(group);
  return (
    <div role="group" aria-labelledby={`${id}-title`} className="flex flex-col gap-1.5">
      <GroupHeading id={id} open={open || held} onToggle={toggle}>
        {title}
      </GroupHeading>
      <GroupBody id={id} open={open || held}>
        <div className="flex flex-col gap-4">{children}</div>
      </GroupBody>
    </div>
  );
}
