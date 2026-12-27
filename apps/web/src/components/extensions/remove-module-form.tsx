import { Dialog } from "@base-ui/react/dialog";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { previewProjectExtensionRemoval, removeProjectExtension } from "#src/api/generated/api";
import type { AddedExtension, ExtensionItem, Project } from "#src/api/generated/api.schemas";
import { ConfirmActions } from "#src/components/confirmation";
import { useRemovalGroups } from "#src/components/extensions/removal-groups";
import { useServerMessages } from "#src/components/extensions/server-messages";
import { FoldList } from "#src/components/fold-list";
import { FormError } from "#src/components/form";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { Button } from "#src/components/ui/button";
import { Input } from "#src/components/ui/input";

/**
 * Removing a module from a branch (ADR 0051), on a branch of its own: its package and what links
 * the project to it go, its tables stay with their rows unless the person asks, and then types its
 * name again, since the next migration drops them.
 */
export function RemoveModuleForm({
  extension,
  project,
  branch,
  onRemoved,
  onBack,
}: {
  extension: ExtensionItem;
  project: Project;
  branch: string;
  onRemoved: (result: AddedExtension) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation(["extensions", "common"]);
  const typed = useId();
  const { refusal } = useServerMessages();
  const [deleteTables, setDeleteTables] = useState(false);
  const [confirm, setConfirm] = useState("");
  // The extensions that need it go with it when the person says so (ADR 0091).
  const [withDependants, setWithDependants] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const preview = useQuery({
    queryKey: ["extension-removal", project.id, extension.id, branch, deleteTables, withDependants],
    queryFn: () =>
      previewProjectExtensionRemoval(project.id, extension.id, {
        branch,
        deleteTables,
        withDependants,
      }),
    retry: false,
    placeholderData: keepPreviousData,
  });
  const shown = preview.data;
  const groupsOf = useRemovalGroups({
    deleteTables,
    onDeleteTables: (next) => {
      setDeleteTables(next);
      setConfirm("");
    },
    withDependants,
    onWithDependants: setWithDependants,
    busy,
  });
  const ready =
    shown !== undefined &&
    // The list shown is that of what is sent, not the one before it.
    !preview.isPlaceholderData &&
    shown.problems.length === 0 &&
    (!deleteTables || confirm === extension.id);

  const remove = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      onRemoved(
        await removeProjectExtension(project.id, extension.id, {
          branch,
          deleteTables,
          withDependants,
          ...(deleteTables ? { confirm } : {}),
        }),
      );
    } catch (error) {
      const reason = refusal(error, extension.name) ?? repositoryRefusal(error as Error);
      setFailure(t("remove.failed", { reason }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex min-h-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) void remove();
      }}
    >
      <Dialog.Title className="text-base font-semibold">
        {t("remove.question", { name: extension.name, project: project.name })}
      </Dialog.Title>
      <Dialog.Description className="text-sm text-muted-foreground">
        {t("remove.intro", { branch })}
      </Dialog.Description>
      <div className="-m-1 min-h-0 overflow-y-auto p-1">
        {shown === undefined ? (
          <p className="text-sm text-muted-foreground" role={preview.isError ? "alert" : undefined}>
            {preview.isError
              ? t("add.previewFailed", { reason: repositoryRefusal(preview.error as Error) })
              : t("add.previewing")}
          </p>
        ) : (
          <FoldList groups={groupsOf(shown)} />
        )}
      </div>
      {deleteTables && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={typed} className="sr-only">
            {t("remove.typeName", { name: extension.id })}
          </label>
          <Input
            id={typed}
            value={confirm}
            placeholder={t("remove.typeName", { name: extension.id })}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </div>
      )}
      {failure !== undefined && <FormError message={failure} />}
      <ConfirmActions>
        <Button type="button" variant="ghost" disabled={busy} onClick={onBack}>
          {t("remove.back")}
        </Button>
        <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button type="submit" variant="destructive" disabled={!ready || busy}>
          {busy ? t("remove.busy") : t("remove.confirm")}
        </Button>
      </ConfirmActions>
    </form>
  );
}
