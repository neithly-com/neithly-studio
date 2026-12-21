import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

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
    <div className="flex min-h-6 items-center justify-between gap-2">
      <h3 id={`${id}-title`} className="min-w-0 text-xs font-medium text-muted-foreground">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-body`}
          title={open ? t("group.fold") : t("group.unfold")}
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
