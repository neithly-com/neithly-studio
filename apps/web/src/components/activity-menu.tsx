import { Popover } from "@base-ui/react/popover";
import { Activity, LoaderCircle } from "lucide-react";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { badgeClassName } from "#src/components/project-status";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { cn } from "#src/lib/utils";

interface Item {
  running: boolean;
  open: boolean;
  close: () => void;
}

interface Group {
  register: (id: string, item: Item) => () => void;
  close: () => void;
  /** Keeps the menu open by itself, whatever its rows do. */
  keep: () => void;
  /** Where the rows go: none while the list is closed. */
  list: HTMLElement | null;
  trigger: RefObject<HTMLButtonElement | null>;
}

const ActivityContext = createContext<Group | null>(null);
const RowContext = createContext(false);

/** The menu that takes the quiet badges, when there is one around. */
export const useActivityMenu = () => useContext(ActivityContext);

/** The first line of what a badge opens: left out in a row of the menu, which already says it. */
export function BadgeSummary({ children }: { children: ReactNode }) {
  return useContext(RowContext) ? null : children;
}

/**
 * One badge for everything the tool does on a branch that asks nothing of the user: at work, done
 * or never run. Five of them side by side pushed the breadcrumb out of the bar at 1024 px. A
 * badge that failed or waits for the user stays on its own, never folded in here. Its children
 * are the statuses: each decides whether it is a badge or a row of this menu (`ActivityRow`).
 */
export function ActivityMenu({ children }: { children: ReactNode }) {
  const { t } = useTranslation("checks");
  const [items, setItems] = useState<ReadonlyMap<string, Item>>(new Map());
  const [shown, setShown] = useState(false);
  const [list, setList] = useState<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const register = useCallback((id: string, item: Item) => {
    setItems((current) => new Map(current).set(id, item));
    return () =>
      setItems((current) => {
        const next = new Map(current);
        next.delete(id);
        return next;
      });
  }, []);
  const all = [...items.values()];
  const running = all.filter((item) => item.running).length;
  // A row asked for by a link of the console opens the menu with it.
  const open = shown || all.some((item) => item.open);
  const close = () => {
    setShown(false);
    for (const item of all) item.close();
  };
  const name = running > 0 ? t("activity.count", { running }) : t("activity.name");
  return (
    <ActivityContext.Provider
      value={{ register, close, keep: () => setShown(true), list, trigger }}
    >
      {children}
      {items.size > 0 && (
        <PopoverRoot open={open} onOpenChange={(next) => (next ? setShown(true) : close())}>
          {/* One width, whatever runs: what is beside it never moves under the pointer. */}
          <Popover.Trigger
            ref={trigger}
            data-activity=""
            className={cn(
              badgeClassName(running > 0 ? "ok" : "neutral", true),
              "min-w-30 justify-center tabular-nums",
            )}
          >
            {running > 0 ? (
              <LoaderCircle aria-hidden className="animate-spin" />
            ) : (
              <Activity aria-hidden />
            )}
            <span>{name}</span>
          </Popover.Trigger>
          <PopoverPopup
            label={t("activity.header")}
            align="end"
            className="flex max-h-[calc(100dvh-5rem)] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-y-auto p-1 text-xs"
          >
            <p className="px-2 py-1.5 text-muted-foreground">{t("activity.header")}</p>
            <div ref={setList} className="flex flex-col" />
          </PopoverPopup>
        </PopoverRoot>
      )}
    </ActivityContext.Provider>
  );
}

/**
 * A status as a row of the menu: what it is and one line of detail. Pressed, it unfolds what its
 * badge would open, with the same buttons.
 */
export function ActivityRow({
  icon,
  title,
  detail,
  running,
  label,
  order,
  open,
  onOpenChange,
  trigger,
  children,
}: {
  icon: ReactNode;
  title: string;
  detail?: ReactNode;
  running: boolean;
  /** The name of the row, as its badge's popup has it. */
  label: string;
  /** Its place in the list, which rows that come and go keep. */
  order: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What takes the focus back after a dialog of the row: the badge of the menu. */
  trigger: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const group = useContext(ActivityContext)!;
  const { register, list } = group;
  const id = useId();
  useLayoutEffect(
    () => register(id, { running, open, close: () => onOpenChange(false) }),
    [register, id, running, open, onOpenChange],
  );
  useImperativeHandle(trigger, () => group.trigger.current!);
  // Closed by one of its own buttons, to show a dialog: the menu goes too. Closed by a press on
  // the row, it only folds.
  const was = useRef(open);
  const folded = useRef(false);
  const { close } = group;
  useLayoutEffect(() => {
    if (was.current && !open && !folded.current) close();
    was.current = open;
    folded.current = false;
  });
  return (
    list &&
    createPortal(
      <div role="group" aria-label={label} style={{ order }} className="flex flex-col">
        <button
          type="button"
          aria-expanded={open}
          className="flex items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted pointer-coarse:py-2.5 [&>svg]:mt-0.5 [&>svg]:size-3.5 [&>svg]:shrink-0"
          onClick={() => {
            folded.current = open;
            // A menu opened by its row (run again from a red badge, a link) stays once folded.
            group.keep();
            onOpenChange(!open);
          }}
        >
          {icon}
          <span className="flex min-w-0 flex-col">
            <span className="text-sm font-medium">{title}</span>
            {detail !== undefined && <span className="text-muted-foreground">{detail}</span>}
          </span>
        </button>
        {open && (
          <RowContext.Provider value={true}>
            <div className="flex flex-col gap-2 py-1 pr-2 pl-7.5">{children}</div>
          </RowContext.Provider>
        )}
      </div>,
      list,
    )
  );
}
