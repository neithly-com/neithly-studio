import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, GitCommitHorizontal } from "lucide-react";
import { type RefObject, useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  deleteRepositoryBranch,
  getGetRepositoryQueryKey,
  getListGoneDraftBranchesQueryKey,
  getPreviewBranchDeletionQueryKey,
  usePreviewBranchDeletion,
} from "#src/api/generated/api";
import type { BranchDeletion, Project, Repository } from "#src/api/generated/api.schemas";
import { ConfirmActions, ConfirmHeading, Consequences } from "#src/components/confirmation";
import { FoldList } from "#src/components/fold-list";
import { FormError } from "#src/components/form";
import { LoadError } from "#src/components/load-state";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { TypeAllHint } from "#src/components/type-all-hint";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Field, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";

/** The most commits named of those a deletion loses: enough to know the work they are. */
const SHOWN_COMMITS = 5;

/**
 * Whether the tool offers to delete a branch (K32): one the repository has, neither its default
 * one nor that of an environment, which the server refuses too.
 */
export function deletable(project: Project, repository: Repository, branch: string) {
  const { workspace } = repository;
  return (
    workspace !== null &&
    branch !== workspace.defaultBranch &&
    workspace.branches.some((one) => one.name === branch) &&
    !project.environments.some((environment) => environment.branch === branch)
  );
}

/**
 * The dialog of « Supprimer la branche », opened from elsewhere: the menu of the branch in the
 * editor, where the branches are managed (#490).
 */
export function DeleteBranchDialog({
  project,
  repository,
  branch,
  open,
  onOpenChange,
  onDeleted,
  finalFocus,
}: {
  project: Project;
  repository: Repository;
  branch: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Once the branch is gone: the editor goes to another. */
  onDeleted: () => void;
  finalFocus: RefObject<HTMLElement | null>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <DialogShell
      alert
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
      className="max-w-[30rem] p-5"
      finalFocus={finalFocus}
    >
      <Deletion
        project={project}
        remote={repository.remote !== null}
        branch={branch}
        busy={busy}
        onBusy={setBusy}
        onDeleted={() => {
          onOpenChange(false);
          onDeleted();
        }}
      />
    </DialogShell>
  );
}

function Deletion({
  project,
  remote,
  branch,
  busy,
  onBusy,
  onDeleted,
}: {
  project: Project;
  /** Whether the project has a remote, where the branch goes too. */
  remote: boolean;
  branch: string;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation(["repository", "common", "shell"]);
  const id = useId();
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState("");
  const [failure, setFailure] = useState<string>();
  // Never from the cache: a commit may have come since it was last read.
  const read = usePreviewBranchDeletion(project.id, { branch }, { query: { gcTime: 0 } });
  const deletion = read.data;
  const unmerged = deletion !== undefined && deletion.commits.total > 0;
  const exact = !unmerged || typed === branch;

  const remove = async (shown: BranchDeletion) => {
    setFailure(undefined);
    onBusy(true);
    try {
      await deleteRepositoryBranch(project.id, {
        name: branch,
        expected: shown.head,
        unmerged: shown.commits.total > 0,
      });
      onDeleted();
    } catch (error) {
      setFailure(repositoryRefusal(error));
      void queryClient.invalidateQueries({
        queryKey: getPreviewBranchDeletionQueryKey(project.id, { branch }),
      });
    } finally {
      onBusy(false);
      // Refused, the tool may have taken the branches of the remote: read again either way.
      void queryClient.invalidateQueries({ queryKey: getGetRepositoryQueryKey(project.id) });
      void queryClient.invalidateQueries({
        queryKey: getListGoneDraftBranchesQueryKey(project.id),
      });
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        // React bubbles the events of a portal through the tree: not to the form of a new branch.
        event.stopPropagation();
        if (deletion !== undefined && exact && !busy) void remove(deletion);
      }}
    >
      <ConfirmHeading
        plain
        title={t("branches.deletion.title", { name: branch })}
        target={branch}
      />
      <Consequences>
        {deletion !== undefined ? (
          <Losses deletion={deletion} remote={remote} />
        ) : read.isError ? (
          <LoadError onRetry={() => void read.refetch()}>
            {t("branches.deletion.unreadable", { reason: repositoryRefusal(read.error) })}
          </LoadError>
        ) : (
          <p className="px-1 text-sm text-muted-foreground">{t("branches.deletion.reading")}</p>
        )}
      </Consequences>
      {unmerged && (
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>
            <span>
              <Trans
                t={t}
                i18nKey="branches.deletion.type"
                values={{ name: branch }}
                components={{ b: <strong className="font-mono font-semibold" /> }}
              />
            </span>
          </FieldLabel>
          <Input
            id={`${id}-name`}
            value={typed}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            onChange={(event) => setTyped(event.target.value)}
          />
        </Field>
      )}
      {failure !== undefined && <FormError message={failure} />}
      <ConfirmActions>
        <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button
          type="submit"
          variant="destructive"
          // On a dialog, the usual tint leaves its text at 4.49:1 in the dark theme.
          className="dark:bg-destructive/15 dark:hover:bg-destructive/25"
          disabled={deletion === undefined || !exact || busy}
        >
          {busy ? t("branches.deletion.deleting") : t("branches.delete")}
        </Button>
      </ConfirmActions>
      {unmerged && <TypeAllHint done={exact}>{t("shell:confirmDeletion.typeAll")}</TypeAllHint>}
    </form>
  );
}

/** What goes with a branch: the commits no other branch holds, and the drafts kept on it, as groups. */
function Losses({ deletion, remote }: { deletion: BranchDeletion; remote: boolean }) {
  const { t } = useTranslation("repository");
  const { commits, drafts, draftPaths } = deletion;
  const shown = commits.items.slice(0, SHOWN_COMMITS);
  const note = "text-sm text-muted-foreground";
  return (
    <>
      {remote && <p className={note}>{t("branches.deletion.remote")}</p>}
      {commits.total === 0 && <p className={note}>{t("branches.deletion.nothingLost")}</p>}
      <FoldList
        groups={[
          {
            id: "commits",
            label: t("branches.deletion.commitsLost"),
            icon: GitCommitHorizontal,
            color: "red",
            count: String(commits.total),
            foot:
              commits.total > shown.length
                ? t("branches.deletion.more", { count: commits.total - shown.length })
                : undefined,
            items: shown.map((commit) => ({
              key: commit.sha,
              name: commit.subject,
              note: t("branches.deletion.commitNote"),
            })),
          },
          {
            id: "drafts",
            label: t("branches.deletion.draftsMoved"),
            icon: FileText,
            color: "amber",
            count: String(drafts),
            foot:
              drafts > draftPaths.length
                ? t("branches.deletion.more", { count: drafts - draftPaths.length })
                : undefined,
            items: draftPaths.map((path) => ({
              key: path,
              name: path,
              code: true,
              note: t("branches.deletion.draftNote"),
            })),
          },
        ]}
      />
    </>
  );
}
