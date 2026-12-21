import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { branchNameSchema } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronRight,
  ChevronsUpDown,
  Download,
  Folder,
  GitBranch,
  GitBranchPlus,
  GitMerge,
  Lock,
  Search,
  Trash2,
} from "lucide-react";
import { type FormEvent, type KeyboardEvent, type RefObject, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  createRepositoryBranch,
  getGetRepositoryQueryKey,
  getReadRepositoryArchiveUrl,
} from "#src/api/generated/api";
import type { Project, Repository } from "#src/api/generated/api.schemas";
import { DeleteBranchDialog, deletable } from "#src/components/branch-deletion";
import { BranchMergeDialog } from "#src/components/branch-merge";
import { FormError } from "#src/components/form";
import { repositoryRefusal } from "#src/components/repository-settings";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { Select } from "#src/components/ui/select";
import { Switch } from "#src/components/ui/switch";
import { cn } from "#src/lib/utils";

// The branch of the editor and its menu (mockup F-branches, lot 6 of the big test): the branch
// worked on, the branches of the repository in folders by their « / », the branches of the
// environments with their names and their protection, and « Créer une branche depuis… ». The
// branches are managed here only (#490): the branch worked on is downloaded or deleted from it too.

interface Workspace {
  defaultBranch: string;
  branches: { name: string }[];
}

/** What a line of the menu is: an option the keys move to. */
type Line =
  | { kind: "branch"; id: string; name: string; label: string; level: number }
  | { kind: "folder"; id: string; folder: string; count: number; open: boolean }
  | { kind: "create"; id: string }
  | { kind: "merge"; id: string }
  | { kind: "download"; id: string }
  | { kind: "delete"; id: string };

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
  names: string[],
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

/**
 * The button of the branch, and its menu: a branch chosen opens in the editor (`onBranch`); one
 * created from another opens too, if asked.
 */
export function BranchMenu({
  project,
  workspace,
  branch,
  onBranch,
  change = false,
  repository,
}: {
  project: Project;
  workspace: Workspace;
  /**
   * The repository, where the menu manages the branch worked on: its code downloaded when the
   * project has no remote, the branch deleted when it may be.
   */
  repository?: Repository | undefined;
  branch: string;
  onBranch: (branch: string) => void;
  /**
   * « Changer de branche » in place of the button that names the branch: the home of the editor
   * says the branch above it (V3-accueil).
   */
  change?: boolean;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [merging, setMerging] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // The folder of the branch worked on is open; the others, closed.
  const [openFolders, setOpenFolders] = useState<ReadonlySet<string>>(
    () => new Set([folderOf(branch)].filter((folder) => folder !== undefined)),
  );

  // The environments that run each branch, and those that protect it.
  const environmentsOf = new Map<string, string[]>();
  const protectedNames = new Set<string>();
  const environmentOrder = new Map<string, number>();
  project.environments.forEach((environment, index) => {
    if (environment.branch === null) return;
    environmentsOf.set(environment.branch, [
      ...(environmentsOf.get(environment.branch) ?? []),
      environment.name,
    ]);
    if (environment.protected) protectedNames.add(environment.branch);
    if (!environmentOrder.has(environment.branch)) environmentOrder.set(environment.branch, index);
  });

  const names = workspace.branches.map((known) => known.name);
  const lines = linesOf(names, query, openFolders, environmentOrder);
  const working: Line = { kind: "branch", id: "working", name: branch, label: branch, level: 0 };
  const create: Line = { kind: "create", id: "create" };
  const merge: Line = { kind: "merge", id: "merge" };
  // Only the branch worked on is downloaded or deleted here: its name is the one on the button.
  const download: Line | undefined =
    repository && repository.remote === null && names.includes(branch)
      ? { kind: "download", id: "download" }
      : undefined;
  const remove: Line | undefined =
    repository && deletable(project, repository, branch)
      ? { kind: "delete", id: "delete" }
      : undefined;
  const actions = [create, merge, download, remove].filter((line) => line !== undefined);
  const options = query.trim() === "" ? [working, ...lines, ...actions] : [...lines, ...actions];
  const current = options.find((line) => line.id === active) ?? options[0];
  const optionId = (line: Line) => `${id}-${line.id}`;

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(undefined);
  };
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
    close();
    if (line.kind === "create") setCreating(true);
    else if (line.kind === "merge") setMerging(true);
    else if (line.kind === "delete") setDeleting(true);
    else if (line.kind === "download") {
      // A link followed by hand: the menu's lines are options, not links.
      const link = document.createElement("a");
      link.href = getReadRepositoryArchiveUrl(project.id, { branch });
      link.download = "";
      link.click();
    } else if (line.name !== branch) onBranch(line.name);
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
      byDefault: name === workspace.defaultBranch,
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
    if (line.kind === "merge") {
      return (
        <div key={line.id} {...common} className={look}>
          <GitMerge aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span>{t("branch.mergeInto")}</span>
        </div>
      );
    }
    if (line.kind === "download") {
      return (
        <div key={line.id} {...common} className={look}>
          <Download aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 truncate">{t("branch.download", { branch })}</span>
        </div>
      );
    }
    if (line.kind === "delete") {
      return (
        <div key={line.id} {...common} className={cn(look, "text-destructive")}>
          <Trash2 aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 truncate">{t("branch.delete", { branch })}</span>
        </div>
      );
    }
    if (line.kind === "create") {
      return (
        <div key={line.id} {...common} className={look}>
          <GitBranchPlus aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span>{t("branch.createFrom")}</span>
        </div>
      );
    }
    const notes = notesOf(line.name);
    const isCurrent = line.name === branch;
    return (
      <div
        key={line.id}
        {...common}
        // Its whole name, and what the eye reads beside it.
        aria-label={[
          line.name,
          isCurrent && t("branch.working"),
          notes.byDefault && t("common:defaultBranch"),
          notes.environments,
          notes.locked && t("branch.locked"),
        ]
          .filter(Boolean)
          .join(", ")}
        className={cn(look, "py-1", line.level > 0 && "pl-8")}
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
      <PopoverRoot
        open={open}
        onOpenChange={(next) => {
          if (next) setOpen(true);
          else close();
        }}
      >
        {change ? (
          <Popover.Trigger ref={trigger} render={<Button variant="outline" size="sm" />}>
            <GitBranch aria-hidden /> {t("branch.change")}
          </Popover.Trigger>
        ) : (
          <Popover.Trigger
            ref={trigger}
            render={
              <Button variant="outline" size="sm" className="w-full justify-start font-normal" />
            }
            aria-label={t("branch.named", { branch })}
          >
            <GitBranch aria-hidden />
            <span className="min-w-0 flex-1 truncate text-left font-mono">{branch}</span>
            <ChevronsUpDown aria-hidden className="text-muted-foreground" />
          </Popover.Trigger>
        )}
        <PopoverPopup
          label={t("branch.list")}
          initialFocus={field}
          className="flex w-[min(22rem,calc(100vw-1rem))] flex-col p-0"
        >
          <div className="border-b p-2">
            <label className="flex h-8 items-center gap-2 rounded-lg border border-input px-2.5 text-muted-foreground focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/14 pointer-coarse:h-11">
              <Search aria-hidden className="size-3.5 flex-none" />
              <input
                ref={field}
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
            // and « Créer une branche depuis… » below, however many there are.
            className="flex max-h-[min(24rem,60vh)] min-h-0 flex-col p-1.5"
          >
            {query.trim() === "" && (
              <div role="group" aria-labelledby={`${id}-working`} className="flex flex-col">
                <div
                  id={`${id}-working`}
                  className="px-2 pt-1 pb-0.5 text-[10.5px] font-semibold tracking-[0.06em] text-muted-foreground uppercase"
                >
                  {t("branch.workingTitle")}
                </div>
                {row(working)}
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
              <div
                data-branches
                className="flex min-h-0 flex-col overflow-y-auto overscroll-contain"
              >
                {lines.map(row)}
              </div>
            </div>
            <div className="mt-1 flex flex-col border-t pt-1">{actions.map(row)}</div>
          </div>
        </PopoverPopup>
      </PopoverRoot>
      <BranchMergeDialog
        project={project}
        source={branch}
        branches={names}
        open={merging}
        onOpenChange={setMerging}
        finalFocus={trigger}
      />
      {repository && (
        <DeleteBranchDialog
          project={project}
          repository={repository}
          branch={branch}
          open={deleting}
          onOpenChange={setDeleting}
          // The branch is gone: the editor goes to the default one.
          onDeleted={() => onBranch(workspace.defaultBranch)}
          finalFocus={trigger}
        />
      )}
      <NewBranchDialog
        open={creating}
        onOpenChange={setCreating}
        project={project}
        names={names}
        from={startOf(project, workspace, names) ?? branch}
        onCreated={(name, goTo) => {
          if (goTo) onBranch(name);
        }}
        finalFocus={trigger}
      />
    </>
  );
}

/**
 * The branch a new one starts from: that of Dev, where the work is, or else the default one. A
 * project the tool made has only the code it started with on its default branch, Production's.
 */
function startOf(project: Project, workspace: Workspace, names: string[]) {
  const dev = project.environments.find((environment) => environment.slug === "dev")?.branch;
  return [dev, workspace.defaultBranch].find((name) => name != null && names.includes(name));
}

/**
 * « Créer une branche » (F-branches): its name, the branch it starts from, and whether the editor
 * goes on it once made. The name is checked as the API checks it before it is sent.
 */
function NewBranchDialog({
  open,
  onOpenChange,
  project,
  names,
  from: defaultFrom,
  onCreated,
  finalFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: Project;
  names: string[];
  from: string;
  onCreated: (name: string, goTo: boolean) => void;
  finalFocus: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useTranslation(["editor", "common"]);
  const ids = { name: useId(), from: useId() };
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [from, setFrom] = useState(defaultFrom);
  const [goTo, setGoTo] = useState(true);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName("");
      setFrom(defaultFrom);
      setGoTo(true);
      setTried(false);
      setFailure(undefined);
    }
  }

  const parsed = branchNameSchema.safeParse(name);
  const nameProblem = parsed.success
    ? names.includes(parsed.data)
      ? t("branch.exists")
      : undefined
    : parsed.error.issues[0]?.message;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    setFailure(undefined);
    if (!parsed.success || nameProblem !== undefined) return;
    setSending(true);
    try {
      await createRepositoryBranch(project.id, { name: parsed.data, from });
      await queryClient.invalidateQueries({ queryKey: getGetRepositoryQueryKey(project.id) });
      onOpenChange(false);
      onCreated(parsed.data, goTo);
    } catch (error) {
      setFailure(repositoryRefusal(error));
    } finally {
      setSending(false);
    }
  };

  const shownProblem = tried ? nameProblem : undefined;
  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (!sending) onOpenChange(next);
      }}
      finalFocus={finalFocus}
      className="flex w-[min(calc(100vw-2rem),28rem)] max-w-none flex-col gap-4 p-5"
    >
      <div className="flex items-center gap-3">
        <GitBranchPlus aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <Dialog.Title className="text-base font-semibold">{t("branch.createTitle")}</Dialog.Title>
      </div>
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <Field>
          <FieldLabel htmlFor={ids.name}>{t("common:fields.name")}</FieldLabel>
          <Input
            id={ids.name}
            value={name}
            className="font-mono"
            autoComplete="off"
            spellCheck={false}
            placeholder="feature/pdf-invoices"
            aria-invalid={shownProblem !== undefined || undefined}
            aria-describedby={`${ids.name}-hint`}
            onChange={(changed) => setName(changed.target.value)}
          />
          <FieldDescription
            id={`${ids.name}-hint`}
            className={cn(shownProblem && "text-destructive")}
          >
            {shownProblem ?? t("branch.slashHint")}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={ids.from}>{t("branch.from")}</FieldLabel>
          <Select
            id={ids.from}
            value={from}
            className="font-mono"
            onChange={(changed) => setFrom(changed.target.value)}
          >
            {names.map((known) => (
              <option key={known} value={known}>
                {known}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2 self-start text-sm">
          <Switch checked={goTo} onCheckedChange={setGoTo} disabled={sending} />
          {t("branch.switch")}
        </label>
        <FormError message={failure} />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Dialog.Close render={<Button variant="ghost" />} disabled={sending}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button type="submit" disabled={sending}>
            <GitBranchPlus aria-hidden /> {sending ? t("common:creating") : t("branch.create")}
          </Button>
        </div>
      </form>
    </DialogShell>
  );
}
