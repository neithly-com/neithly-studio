import { Popover } from "@base-ui/react/popover";
import { useRouterState } from "@tanstack/react-router";
import { Activity, LoaderCircle } from "lucide-react";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { badgeClassName, type Tone } from "#src/components/project-status";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { cn } from "#src/lib/utils";

export interface Item {
  running: boolean;
  open: boolean;
  close: () => void;
  tone: Tone;
  /** Whether it counts on the button: a real problem, not a state that is only worth knowing. */
  counts: boolean;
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

// The menu is in the header of every page of a project, while the rows come from that bar (the
// remote, the disk) and from the page under it (the editor's jobs): two trees that no context
// joins. So its state is one store of the module, which a row reaches wherever it is drawn.
interface State {
  items: ReadonlyMap<string, Item>;
  shown: boolean;
  list: HTMLElement | null;
  menus: number;
}

let state: State = { items: new Map(), shown: false, list: null, menus: 0 };
const listeners = new Set<() => void>();
const trigger: RefObject<HTMLButtonElement | null> = { current: null };

const update = (change: Partial<State>) => {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const snapshot = () => state;
const setList = (node: HTMLElement | null) => update({ list: node });

/** Adds a row to the menu; gives what takes it away. */
export const register = (id: string, item: Item) => {
  update({ items: new Map(state.items).set(id, item) });
  return () => {
    const next = new Map(state.items);
    next.delete(id);
    update({ items: next });
  };
};
const closeAll = () => {
  const { items } = state;
  update({ shown: false });
  for (const item of items.values()) item.close();
};
const GROUP: Omit<Group, "list"> = {
  register,
  close: closeAll,
  keep: () => update({ shown: true }),
  trigger,
};

/** The menu that takes the statuses, when there is one around. */
export function useActivityMenu(): Group | null {
  const current = useSyncExternalStore(subscribe, snapshot);
  return current.menus > 0 ? { ...GROUP, list: current.list } : null;
}

/** The first line of what a badge opens: left out in a row of the menu, which already says it. */
export function BadgeSummary({ children }: { children: ReactNode }) {
  return useContext(RowContext) ? null : children;
}

const RowContext = createContext(false);

/**
 * One button for everything the tool does that asks little of the user, in the header of every
 * page of a project: the remote, the disk, Local, the checks of the branch. What fails or waits
 * for the user counts on it (red for a failure, amber for a warning); a state worth knowing but
 * that asks nothing, such as tests never run, only fills the list. The execution server and the
 * errors of the code keep a badge of their own. The statuses are its rows (`ActivityRow`).
 */
export function ActivityMenu() {
  const { t } = useTranslation("checks");
  const { items, shown } = useSyncExternalStore(subscribe, snapshot);
  useLayoutEffect(() => {
    update({ menus: state.menus + 1 });
    return () => update({ menus: state.menus - 1, ...(state.menus === 1 ? { shown: false } : {}) });
  }, []);
  // A page that goes leaves the menu folded; a header drawn again on the same page (while it
  // loads) does not close it.
  const pathname = useRouterState({ select: (current) => current.location.pathname });
  const here = useRef(pathname);
  useLayoutEffect(() => {
    if (here.current !== pathname) update({ shown: false });
    here.current = pathname;
  }, [pathname]);
  const all = [...items.values()];
  const running = all.filter((item) => item.running).length;
  const counted = all.filter((item) => item.counts);
  const problems = counted.length;
  const tone: Tone = counted.some((item) => item.tone === "danger")
    ? "danger"
    : problems > 0
      ? "warning"
      : "neutral";
  // A row asked for by a link of the console opens the menu with it.
  const open = shown || all.some((item) => item.open);
  const name =
    problems > 0
      ? t("activity.problems", { count: problems })
      : running > 0
        ? t("activity.count", { running })
        : t("activity.name");
  if (items.size === 0) return null;
  return (
    <PopoverRoot open={open} onOpenChange={(next) => (next ? update({ shown: true }) : closeAll())}>
      {/* One width, whatever runs: what is beside it never moves under the pointer. On a phone, a
          quiet button is its icon alone (its name stays for a screen reader): the bar has no room
          for a word more, and the help of the page took the last pixels of its crumbs. */}
      <Popover.Trigger
        ref={trigger}
        data-activity=""
        className={cn(badgeClassName(tone, true), "justify-center tabular-nums sm:min-w-30")}
      >
        {running > 0 ? (
          <LoaderCircle aria-hidden className="animate-spin" />
        ) : (
          <Activity aria-hidden />
        )}
        <span className={cn(problems === 0 && running === 0 && "max-sm:sr-only")}>{name}</span>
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
  tone = "neutral",
  counts = tone === "danger" || tone === "warning",
  open,
  onOpenChange,
  trigger: focusBack,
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
  /** Its state, which colours the button when it counts. */
  tone?: Tone;
  /** Whether it counts on the button: by default, a failure or a warning. */
  counts?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What takes the focus back after a dialog of the row: the badge of the menu. */
  trigger: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const group = useActivityMenu()!;
  const { list } = group;
  const id = useId();
  useLayoutEffect(
    () => register(id, { running, open, tone, counts, close: () => onOpenChange(false) }),
    [id, running, open, tone, counts, onOpenChange],
  );
  useImperativeHandle(focusBack, () => trigger.current!);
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
