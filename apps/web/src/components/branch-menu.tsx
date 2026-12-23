import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { branchNameSchema } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronsUpDown, Download, GitBranch, GitBranchPlus, GitMerge, Trash2 } from "lucide-react";
import { type FormEvent, type RefObject, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  createRepositoryBranch,
  getGetRepositoryQueryKey,
  getReadRepositoryArchiveUrl,
} from "#src/api/generated/api";
import type { Project, Repository } from "#src/api/generated/api.schemas";
import { DeleteBranchDialog, deletable } from "#src/components/branch-deletion";
import { type BranchAction, BranchList } from "#src/components/branch-list";
import { BranchMergeDialog } from "#src/components/branch-merge";
import { BranchSelect } from "#src/components/branch-select";
import { FormError } from "#src/components/form";
import { RemoteAheadBadge } from "#src/components/remote-ahead-badge";
import { repositoryRefusal } from "#src/components/repository-settings";
import { Button } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { Switch } from "#src/components/ui/switch";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

// The branch of the editor and its menu (mockup F-branches, lot 6 of the big test): the branch
// worked on, the branches of the repository in folders by their « / », the branches of the
// environments with their names and their protection, and « Créer une branche depuis… ». The
// branches are managed here only (#490): the branch worked on is downloaded or deleted from it too.

/** The branches of the repository the menu lists. */
interface Workspace {
  defaultBranch: string;
  branches: { name: string }[];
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
  const [open, setOpen] = useState(false);
  const canWrite = useCanWrite();
  const [creating, setCreating] = useState(false);
  const [merging, setMerging] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const names = workspace.branches.map((known) => known.name);
  const after = (then: () => void) => () => {
    setOpen(false);
    then();
  };
  // Only the branch worked on is downloaded or deleted here: its name is the one on the button.
  // A reader is offered the download alone.
  const actions: BranchAction[] = [
    ...(canWrite
      ? [
          {
            id: "create",
            icon: <GitBranchPlus />,
            label: t("branch.createFrom"),
            onChoose: after(() => setCreating(true)),
          },
          {
            id: "merge",
            icon: <GitMerge />,
            label: t("branch.mergeInto"),
            onChoose: after(() => setMerging(true)),
          },
        ]
      : []),
    ...(repository && repository.remote === null && names.includes(branch)
      ? [
          {
            id: "download",
            icon: <Download />,
            label: t("branch.download", { branch }),
            onChoose: after(() => {
              // A link followed by hand: the menu's lines are options, not links.
              const link = document.createElement("a");
              link.href = getReadRepositoryArchiveUrl(project.id, { branch });
              link.download = "";
              link.click();
            }),
          },
        ]
      : []),
    ...(canWrite && repository && deletable(project, repository, branch)
      ? [
          {
            id: "delete",
            icon: <Trash2 />,
            label: t("branch.delete", { branch }),
            destructive: true,
            onChoose: after(() => setDeleting(true)),
          },
        ]
      : []),
  ];

  return (
    <>
      <PopoverRoot open={open} onOpenChange={setOpen}>
        {change ? (
          <Popover.Trigger ref={trigger} render={<Button variant="outline" size="sm" />}>
            <GitBranch aria-hidden /> {t("branch.change")}
          </Popover.Trigger>
        ) : (
          <div className="flex items-center gap-1.5">
            <Popover.Trigger
              ref={trigger}
              render={
                <Button
                  variant="outline"
                  size="sm"
                  className="min-w-0 flex-1 justify-start font-normal"
                />
              }
              aria-label={t("branch.named", { branch })}
            >
              <GitBranch aria-hidden />
              <span className="min-w-0 flex-1 truncate text-left font-mono">{branch}</span>
              <ChevronsUpDown aria-hidden className="text-muted-foreground" />
            </Popover.Trigger>
            <RemoteAheadBadge projectId={project.id} branch={branch} />
          </div>
        )}
        <PopoverPopup
          label={t("branch.list")}
          initialFocus={field}
          className="flex w-[min(22rem,calc(100vw-1rem))] flex-col p-0"
        >
          <BranchList
            names={names}
            project={project}
            defaultBranch={workspace.defaultBranch}
            working={branch}
            actions={actions}
            searchRef={field}
            onPick={(name) => {
              setOpen(false);
              if (name !== branch) onBranch(name);
            }}
          />
        </PopoverPopup>
      </PopoverRoot>
      <BranchMergeDialog
        project={project}
        source={branch}
        branches={names}
        defaultBranch={workspace.defaultBranch}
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
          <BranchSelect
            id={ids.from}
            value={from}
            names={names}
            project={project}
            onValueChange={setFrom}
          />
        </Field>
        <label className="flex items-center gap-2 self-start text-sm">
          <Switch checked={goTo} onCheckedChange={setGoTo} disabled={sending} />
          {t("branch.switch")}
        </label>
        <FormError message={failure} />
        <DialogActions>
          <Dialog.Close render={<Button variant="ghost" />} disabled={sending}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button type="submit" disabled={sending}>
            <GitBranchPlus aria-hidden /> {sending ? t("common:creating") : t("branch.create")}
          </Button>
        </DialogActions>
      </form>
    </DialogShell>
  );
}
