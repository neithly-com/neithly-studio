import { Check, ChevronRight, Folder, GitBranch, Lock, Search } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Project } from "#src/api/generated/api.schemas";
import { cn } from "#src/lib/utils";

// The list of branches the editor opens from its branch button (mockup F-branches), and every
// other place that asks for a branch (#942): a search bar, the branches in folders by their « / »,
// the branches of the environments with their names and their protection. One list, so that a
// branch is chosen the same way everywhere.

/** What a line of the list is: an option the keys move to. */
type Line =
  | { kind: "branch"; id: string; name: string; label: string; level: number }
  | { kind: "folder"; id: string; folder: string; count: number; open: boolean }
  | { kind: "action"; id: string };

/** A line under the branches that does something else than choose one (create, merge…). */
export interface BranchAction {
  id: string;
  icon: ReactNode;
  label: string;
  destructive?: boolean;
  onChoose: () => void;
}

/** The folder of a branch, its first part before a « / »; none at the root. */
function folderOf(name: string) {
  const slash = name.indexOf("/");
  return slash > 0 ? name.slice(0, slash) : undefined;
}

/**
 * The branches of the menu, without the branch worked on and « Créer une branche depuis… », which
 * stay above and below them as they scroll. Searched, the branches that hold the words, whole. Otherwise, the
 * folders first, each with its branches when open, then the branches at the root: the others
 * first, then those of the environments, in the order of the environments.
 */
function linesOf(
  names: readonly string[],
  query: string,
  open: ReadonlySet<string>,
  environmentOrder: Map<string, number>,
): Line[] {
  const words = query.trim().toLowerCase();
  if (words !== "") {
    return names
      .filter((name) => name.toLowerCase().includes(words))
      .map((name): Line => ({ kind: "branch", id: `b:${name}`, name, label: name, level: 0 }));
  }
  const folders = new Map<string, string[]>();
  const atRoot: string[] = [];
  for (const name of names) {
    const folder = folderOf(name);
    if (folder === undefined) atRoot.push(name);
    else folders.set(folder, [...(folders.get(folder) ?? []), name]);
  }
  const lines: Line[] = [];
  for (const [folder, inside] of [...folders].toSorted(([a], [b]) => a.localeCompare(b))) {
    const isOpen = open.has(folder);
    lines.push({ kind: "folder", id: `f:${folder}`, folder, count: inside.length, open: isOpen });
    if (isOpen) {
      for (const name of inside.toSorted((a, b) => a.localeCompare(b))) {
        lines.push({
          kind: "branch",
          id: `b:${name}`,
          name,
          label: name.slice(folder.length + 1),
          level: 1,
        });
      }
    }
  }
  const order = (name: string) => environmentOrder.get(name) ?? -1;
  for (const name of atRoot.toSorted((a, b) => order(a) - order(b) || a.localeCompare(b))) {
    lines.push({ kind: "branch", id: `b:${name}`, name, label: name, level: 0 });
  }
  return lines;
}

/** The environments that run each branch, and those that protect it, from the project's own. */
function notesFor(project: Project | undefined) {
  const environmentsOf = new Map<string, string[]>();
  const protectedNames = new Set<string>();
  const environmentOrder = new Map<string, number>();
  project?.environments.forEach((environment, index) => {
    if (environment.branch === null) return;
    environmentsOf.set(environment.branch, [
      ...(environmentsOf.get(environment.branch) ?? []),
      environment.name,
    ]);
    if (environment.protected) protectedNames.add(environment.branch);
    if (!environmentOrder.has(environment.branch)) environmentOrder.set(environment.branch, index);
  });
  return { environmentsOf, protectedNames, environmentOrder };
}

/**
 * The body of the popup of a branch: its search bar and its list. `selected` is the branch the
 * field holds (checked); `working` pins the branch worked on above the others, as the editor
 * does; `actions` are lines pinned below. The keys stay in the search bar. A branch `disabled`
 * says why in its label and cannot be chosen.
 */
export function BranchList({
  names,
  project,
  defaultBranch,
  selected,
  working,
  actions = [],
  disabled,
  searchRef,
  onPick,
}: {
  names: readonly string[];
  /** Its environments name the branches they run and say which are protected. */
  project?: Project | undefined;
  defaultBranch?: string | undefined;
  selected?: string | undefined;
  working?: string | undefined;
  actions?: BranchAction[];
  disabled?: (name: string) => boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  onPick: (name: string) => void;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string>();
  // The folder of the branch held is open; the others, closed.
  const [openFolders, setOpenFolders] = useState<ReadonlySet<string>>(
    () => new Set([folderOf(working ?? selected ?? "")].filter((folder) => folder !== undefined)),
  );
  const { environmentsOf, protectedNames, environmentOrder } = notesFor(project);

  // The branch worked on is pinned above while nothing is searched: not repeated in the list below.
  // Searched, the pin is gone and it is found among the others.
  const pinnedAbove = working !== undefined && query.trim() === "";
  const lines = linesOf(
    pinnedAbove ? names.filter((name) => name !== working) : names,
    query,
    openFolders,
    environmentOrder,
  );
  const pinned: Line | undefined =
    working === undefined
      ? undefined
      : { kind: "branch", id: "working", name: working, label: working, level: 0 };
  const actionLines = actions.map((action): Line => ({ kind: "action", id: `a:${action.id}` }));
  const options = [...(query.trim() === "" && pinned ? [pinned] : []), ...lines, ...actionLines];
  const current = options.find((line) => line.id === active) ?? options[0];
  const optionId = (line: Line) => `${id}-${line.id}`;

  const choose = (line: Line | undefined) => {
    if (!line) return;
    if (line.kind === "folder") {
      setOpenFolders((before) => {
        const next = new Set(before);
        if (line.open) next.delete(line.folder);
        else next.add(line.folder);
        return next;
      });
      return;
    }
    if (line.kind === "action") {
      actions.find((action) => `a:${action.id}` === line.id)?.onChoose();
      return;
    }
    if (disabled?.(line.name)) return;
    onPick(line.name);
  };
  const move = (by: number) => {
    if (options.length === 0) return;
    const index = current ? options.indexOf(current) : -1;
    const next = options[(index + by + options.length) % options.length];
    if (next) {
      setActive(next.id);
      document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
    }
  };
  const onKeyDown = (keyed: KeyboardEvent<HTMLInputElement>) => {
    switch (keyed.key) {
      case "ArrowDown":
        move(1);
        break;
      case "ArrowUp":
        move(-1);
        break;
      case "Enter":
        choose(current);
        break;
      default:
        return;
    }
    keyed.preventDefault();
  };

  const notesOf = (name: string) => {
    const environments = environmentsOf.get(name);
    return {
      environments: environments?.join(" · "),
      // Beside the branch, the first of them and how many more: the line keeps its width.
      environmentsShort:
        environments && environments.length > 1
          ? t("branch.environmentsMore", { first: environments[0], count: environments.length - 1 })
          : environments?.[0],
      locked: protectedNames.has(name),
      byDefault: name === defaultBranch,
    };
  };

  const row = (line: Line) => {
    const chosen = line === current;
    const common = {
      id: optionId(line),
      role: "option" as const,
      "aria-selected": chosen,
      onPointerMove: () => setActive(line.id),
      // The field keeps the focus, and the keys.
      onMouseDown: (press: { preventDefault: () => void }) => press.preventDefault(),
      onClick: () => choose(line),
    };
    const look = cn(
      "flex min-h-7 cursor-default items-center gap-2 rounded-md px-2 text-[13px] pointer-coarse:min-h-11",
      chosen ? "bg-accent text-foreground" : "text-foreground/85",
    );
    if (line.kind === "folder") {
      return (
        <div
          key={line.id}
          {...common}
          aria-expanded={line.open}
          aria-label={
            line.open
              ? t("branch.folder", { folder: line.folder })
              : t("branch.folderClosed", { folder: line.folder, count: line.count })
          }
          className={look}
        >
          <ChevronRight
            aria-hidden
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform duration-base",
              line.open && "rotate-90",
            )}
          />
          <Folder aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="font-mono">{line.folder} /</span>
          {!line.open && (
            <span className="ml-auto text-xs text-muted-foreground">
              {t("branch.count", { count: line.count })}
            </span>
          )}
        </div>
      );
    }
    if (line.kind === "action") {
      const action = actions.find((one) => `a:${one.id}` === line.id);
      if (!action) return null;
      return (
        <div
          key={line.id}
          {...common}
          className={cn(look, action.destructive && "text-destructive")}
        >
          <span
            aria-hidden
            className={cn(
              "flex shrink-0 items-center [&>svg]:size-4",
              !action.destructive && "text-muted-foreground",
            )}
          >
            {action.icon}
          </span>
          <span className="min-w-0 truncate">{action.label}</span>
        </div>
      );
    }
    const notes = notesOf(line.name);
    const isCurrent = line.name === (working ?? selected);
    const locked = disabled?.(line.name) ?? false;
    return (
      <div
        key={line.id}
        {...common}
        aria-disabled={locked || undefined}
        // Its whole name, and what the eye reads beside it.
        aria-label={[
          line.name,
          working !== undefined && isCurrent && t("branch.working"),
          notes.byDefault && t("common:defaultBranch"),
          notes.environments,
          notes.locked && t("branch.locked"),
        ]
          .filter(Boolean)
          .join(", ")}
        className={cn(look, "py-1", line.level > 0 && "pl-8", locked && "opacity-50")}
      >
        <GitBranch
          aria-hidden
          className={cn("size-4 shrink-0", isCurrent ? "text-primary" : "text-muted-foreground")}
        />
        <span className={cn("min-w-0 flex-1 truncate font-mono", isCurrent && "font-medium")}>
          {line.label}
        </span>
        {notes.locked && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-sm border px-1 text-[10.5px] leading-4 text-muted-foreground">
            <Lock aria-hidden className="size-2.5" /> {t("branch.readOnly")}
          </span>
        )}
        {(notes.environmentsShort ?? notes.byDefault) && (
          <span className="shrink-0 text-[11px] text-muted-foreground">
            {notes.environmentsShort ?? t("common:defaultBranch")}
          </span>
        )}
        {isCurrent && <Check aria-hidden className="size-3.5 shrink-0 text-primary" />}
      </div>
    );
  };

  const empty = query.trim() !== "" && lines.length === 0;
  return (
    <>
      <div className="border-b p-2">
        <label className="flex h-8 items-center gap-2 rounded-lg border border-input px-2.5 text-muted-foreground focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/14 pointer-coarse:h-11">
          <Search aria-hidden className="size-3.5 flex-none" />
          <input
            ref={searchRef}
            role="combobox"
            aria-label={t("branch.search")}
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={current ? optionId(current) : undefined}
            aria-autocomplete="list"
            value={query}
            placeholder={t("branch.search")}
            autoComplete="off"
            spellCheck={false}
            onChange={(change) => {
              setQuery(change.target.value);
              setActive(undefined);
            }}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>
      <div
        id={`${id}-list`}
        role="listbox"
        aria-label={t("branch.list")}
        // Only the branches of the repository scroll: the branch worked on stays above them,
        // and the actions below, however many there are.
        className="flex max-h-[min(24rem,60vh)] min-h-0 flex-col p-1.5"
      >
        {query.trim() === "" && pinned && (
          <div role="group" aria-labelledby={`${id}-working`} className="flex flex-col">
            <div
              id={`${id}-working`}
              className="px-2 pt-1 pb-0.5 text-[10.5px] font-semibold tracking-[0.06em] text-muted-foreground uppercase"
            >
              {t("branch.workingTitle")}
            </div>
            {row(pinned)}
          </div>
        )}
        <div role="group" aria-labelledby={`${id}-all`} className="flex min-h-0 flex-col">
          <div
            id={`${id}-all`}
            className="px-2 pt-2 pb-0.5 text-[10.5px] font-semibold tracking-[0.06em] text-muted-foreground uppercase"
          >
            {query.trim() === "" ? t("branch.ofRepository") : t("branch.found")}
          </div>
          {empty && (
            <p className="px-2 py-2 text-xs text-muted-foreground">
              {t("branch.noMatch", { query: query.trim() })}
            </p>
          )}
          <div data-branches className="flex min-h-0 flex-col overflow-y-auto overscroll-contain">
            {lines.map(row)}
          </div>
        </div>
        {actionLines.length > 0 && (
          <div className="mt-1 flex flex-col border-t pt-1">{actionLines.map(row)}</div>
        )}
      </div>
    </>
  );
}
