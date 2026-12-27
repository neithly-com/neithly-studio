import { Dialog } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation, Trans } from "react-i18next";

import { useReadElementIndex, useReadRepositoryFiles } from "#src/api/generated/api";
import type { DraftsDraftsItemKind, Project } from "#src/api/generated/api.schemas";
import { ConfirmActions, ConfirmHeading, Consequences } from "#src/components/confirmation";
import { deletionGroups } from "#src/components/delete-file-groups";
import {
  type DeletionPlan,
  DeletionWaits,
  deletionPlan,
  MAX_DELETED,
} from "#src/components/deletion-plan";
import { FoldList } from "#src/components/fold-list";
import { FormError } from "#src/components/form";
import { repositoryRefusal } from "#src/components/repository-settings";
import { RunsLeftSaid, useEnvironmentReadings } from "#src/components/runs-left";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { InlineCode } from "#src/components/ui/inline-code";
import { fileName, migrationNote } from "#src/lib/editor/files";
import { retiringOf, runsLeftOf } from "#src/lib/runs/retiring";

/**
 * The red of a destructive button on a dialog, a little lighter in the dark theme, as the other
 * deletions have it: on the surface of a dialog, the usual tint leaves its text at 4.49:1.
 */
const onDialog = "dark:bg-destructive/15 dark:hover:bg-destructive/25";

const note = "text-sm text-muted-foreground";

/** The draft of a file, as its deletion reads it. */
type DraftKinds = ReadonlyMap<string, { kind: DraftsDraftsItemKind }>;

/**
 * The files of a folder as the editor shows them, those only a draft adds included, those one
 * deletes left out.
 */
function filesUnder(folder: string, paths: readonly string[], drafts: DraftKinds) {
  const added = [...drafts].flatMap(([path, { kind }]) => (kind === "added" ? [path] : []));
  return [...new Set([...paths, ...added])]
    .filter((path) => path.startsWith(`${folder}/`) && drafts.get(path)?.kind !== "deleted")
    .toSorted();
}

/**
 * « Supprimer » a file from the explorer's menu (F-deplacer), asked once: the deletion is a draft
 * until the next commit, which « Garder le fichier » gives up. What it does lose is said: the
 * changes of a file modified, the whole of a file that only a draft adds. Before it is asked, the
 * other files are read (the owner's ask of 2026-12-09): what creating its element wrote in them
 * goes with it, said here; what still names it is listed, each line opening its file there. The
 * code of a version that unfinished runs still use says how many, and where: without it they are
 * blocked (test of 2026-12-15, K22). The `package.json` of an application says that it goes with
 * it (test of 2026-12-16).
 *
 * A folder goes with all its files, as drafts too (test of 2026-12-15, L15): an application made
 * by mistake had to be deleted file by file. Not one that holds migrations: the databases that
 * applied them would no longer follow the repository.
 */
export function DeleteFileDialog({
  projectId,
  environments,
  applications,
  path,
  folder = false,
  branch,
  drafts,
  open,
  onOpenChange,
  onDelete,
  onShow,
  finalFocus,
}: {
  projectId: string;
  /** Those of the project, whose runs may need the file. */
  environments: Project["environments"];
  /** Those of the project, each known by the `package.json` of its folder. */
  applications: readonly { slug: string; name: string }[];
  /** The file or the folder, kept while the dialog closes. */
  path: string;
  folder?: boolean;
  branch: string;
  /** The drafts of the branch when the deletion was asked, kept while the dialog closes. */
  drafts: DraftKinds;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Settles once it is deleted, with the files that listed it, or rejects with why not. */
  onDelete: (files: string[], plan: DeletionPlan) => Promise<void>;
  /** Opens a file at a line, from 1: the dialog closes. */
  onShow: (path: string, line: number) => void;
  /** What takes the focus once it closes. */
  finalFocus?: Dialog.Popup.Props["finalFocus"];
}) {
  const { t } = useTranslation(["editor", "common"]);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFailure(undefined);
  }
  const kind = drafts.get(path)?.kind;
  const all = useReadRepositoryFiles(
    projectId,
    { branch },
    { query: { enabled: open && folder, staleTime: 0 } },
  );
  const files = !folder
    ? [path]
    : all.data === undefined || all.isFetching
      ? undefined
      : filesUnder(path, all.data.paths, drafts);
  const count = files?.length ?? 0;
  const refusal = !folder
    ? undefined
    : all.isError
      ? t("deletion.unlisted", { reason: repositoryRefusal(all.error) })
      : files === undefined
        ? undefined
        : all.data?.truncated || count > MAX_DELETED
          ? t("deletion.tooManyFiles", { most: MAX_DELETED })
          : count === 0
            ? // Nothing there at all, in the settings for an application of another branch.
              t(
                all.data?.paths.some((file) => file.startsWith(`${path}/`))
                  ? "deletion.allDeleted"
                  : "deletion.notThere",
                { branch },
              )
            : files.some((file) => migrationNote(file) !== undefined)
              ? t("deletion.migrations")
              : undefined;
  // Read again at each opening: the branch and its drafts may have changed since.
  const plan = useQuery({
    queryKey: ["deletion-plan", projectId, branch, files],
    queryFn: () => deletionPlan(projectId, branch, files ?? []),
    enabled: open && files !== undefined && refusal === undefined,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const index = useReadElementIndex(
    projectId,
    { branch },
    { query: { enabled: open, staleTime: 30_000 } },
  );
  // A workflow run in a request leaves no run to go on with.
  const codes = (index.data?.elements ?? []).flatMap((element) =>
    element.kind === "workflow" &&
    element.trigger?.type !== "http" &&
    element.slug !== undefined &&
    files?.includes(element.path)
      ? [{ slug: element.slug, version: element.version }]
      : [],
  );
  const readings = useEnvironmentReadings(projectId, environments, open && codes.length > 0);
  const needed = codes
    .map((code) => ({ code, left: runsLeftOf(code.slug, code.version, readings) }))
    .filter(({ left }) => left.length > 0);
  // The same environments whatever the workflow: said once.
  const unknown = codes
    .map((code) => retiringOf(code.slug, code.version, readings))
    .find((retiring) => retiring?.kind === "waiting");
  const ready = plan.data !== undefined && !plan.isFetching && !plan.isError;
  const gone = applications.filter(({ slug }) => files?.includes(`apps/${slug}/package.json`));

  const confirm = async () => {
    if (!plan.data || files === undefined) return;
    setSending(true);
    setFailure(undefined);
    try {
      await onDelete(files, plan.data);
      onOpenChange(false);
    } catch (error) {
      setFailure(t("deletion.refused", { reason: repositoryRefusal(error) }));
    } finally {
      setSending(false);
    }
  };

  return (
    <DialogShell
      alert
      open={open}
      onOpenChange={(next) => {
        if (!sending) onOpenChange(next);
      }}
      finalFocus={finalFocus}
      className="flex max-h-[calc(100dvh-2rem)] w-[min(calc(100vw-2rem),32rem)] flex-col gap-4 p-5"
    >
      <ConfirmHeading
        plain
        title={
          <Trans
            t={t}
            i18nKey={folder ? "deletion.folderTitle" : "deletion.title"}
            values={{ file: fileName(path) }}
            components={{ code: <span className="font-mono" /> }}
          />
        }
        target={path}
      />
      <Consequences>
        <p className={note}>
          {folder ? (
            count > 0 &&
            refusal === undefined && (
              <Trans
                t={t}
                i18nKey="deletion.folderHint"
                count={count}
                values={{ branch }}
                components={{ code: <InlineCode /> }}
              />
            )
          ) : kind === "added" ? (
            t("deletion.onlyDraft")
          ) : (
            <Trans
              t={t}
              i18nKey="deletion.hint"
              values={{ branch }}
              components={{ code: <InlineCode /> }}
            />
          )}
        </p>
        {refusal === undefined &&
          gone.map((application) => (
            <p key={application.slug} className={note}>
              <Trans
                t={t}
                i18nKey={folder ? "deletion.folderApplication" : "deletion.application"}
                values={{ name: application.name, branch }}
                components={{ code: <InlineCode /> }}
              />
            </p>
          ))}
        {needed.map(({ code, left }) => (
          <p key={`${code.slug}@${code.version}`} role="alert" className="text-sm text-destructive">
            <RunsLeftSaid {...code} left={left} />
          </p>
        ))}
        {needed.length === 0 && unknown?.kind === "waiting" && (
          <p className={note}>
            {t("deletion.runsUnknown", {
              environments: unknown.environments
                .map((environment) => `${environment.name} ${environment.why}`)
                .join(", "),
            })}
          </p>
        )}
        {/* Even over the plan of a former opening: deleting takes the one read now. */}
        {refusal !== undefined ? (
          <FormError message={refusal} />
        ) : plan.isError ? (
          <div className="flex flex-col items-start gap-2">
            <FormError
              message={
                plan.error instanceof DeletionWaits
                  ? plan.error.message
                  : t("deletion.unsearched", { reason: repositoryRefusal(plan.error) })
              }
            />
            <Button variant="outline" size="sm" onClick={() => void plan.refetch()}>
              {t("common:actions.retry")}
            </Button>
          </div>
        ) : !ready ? (
          <p role="status" className={note}>
            {t("deletion.searching")}
          </p>
        ) : (
          <FoldList
            groups={deletionGroups({
              t,
              folder,
              path,
              files: files ?? [],
              drafts,
              plan: plan.data,
              onShow,
            })}
          />
        )}
        {ready && !plan.data.complete && <p className={note}>{t("deletion.partial")}</p>}
      </Consequences>
      {failure !== undefined && <FormError message={failure} />}
      <ConfirmActions>
        <Dialog.Close render={<Button variant="ghost" />} disabled={sending}>
          {needed.length > 0 && !folder ? t("deletion.keep") : t("common:actions.cancel")}
        </Dialog.Close>
        <Button
          variant="destructive"
          className={onDialog}
          disabled={sending || !ready || refusal !== undefined}
          onClick={() => void confirm()}
        >
          <Trash2 aria-hidden />{" "}
          {sending
            ? t("deletion.deleting")
            : t(needed.length > 0 ? "deletion.deleteAnyway" : "deletion.delete")}
        </Button>
      </ConfirmActions>
    </DialogShell>
  );
}
