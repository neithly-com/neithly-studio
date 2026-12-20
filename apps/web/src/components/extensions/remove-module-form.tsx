import { Dialog } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { previewProjectExtensionRemoval, removeProjectExtension } from "#src/api/generated/api";
import type { AddedExtension, ExtensionItem, Project } from "#src/api/generated/api.schemas";
import { errorMessage } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { Checkbox } from "#src/components/ui/checkbox";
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
  const [deleteTables, setDeleteTables] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const preview = useQuery({
    queryKey: ["extension-removal", project.id, extension.id, branch, deleteTables],
    queryFn: () =>
      previewProjectExtensionRemoval(project.id, extension.id, { branch, deleteTables }),
    retry: false,
  });
  const shown = preview.data;
  const removed = shown?.files.filter((file) => file.change === "removed").length ?? 0;
  const ready =
    shown !== undefined &&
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
          ...(deleteTables ? { confirm } : {}),
        }),
      );
    } catch (error) {
      setFailure(t("remove.failed", { reason: errorMessage(error as Error) }));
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
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto text-sm" data-scroll="">
        {shown === undefined ? (
          <p className="text-muted-foreground" role={preview.isError ? "alert" : undefined}>
            {preview.isError
              ? t("add.previewFailed", { reason: errorMessage(preview.error as Error) })
              : t("add.previewing")}
          </p>
        ) : shown.problems.length > 0 ? (
          <ul role="alert" className="flex flex-col gap-1 text-destructive">
            {shown.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : (
          <>
            <p>{t("remove.files", { count: removed, branch })}</p>
            {shown.tables.length > 0 && (
              <p>
                {deleteTables
                  ? t("remove.tablesDropped", {
                      tables: shown.tables.map((table) => table.name).join(", "),
                    })
                  : t("remove.tablesKept", {
                      tables: shown.tables.map((table) => table.name).join(", "),
                    })}
              </p>
            )}
            {shown.warnings.length > 0 && (
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                {shown.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            )}
          </>
        )}
        {(shown?.tables.length ?? 0) > 0 && (
          <label className="flex items-center gap-2">
            <Checkbox
              checked={deleteTables}
              disabled={busy}
              onChange={(event) => {
                setDeleteTables(event.target.checked);
                setConfirm("");
              }}
            />
            {t("remove.deleteTables")}
          </label>
        )}
        {deleteTables && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={typed} className="text-sm">
              {t("remove.typeName", { name: extension.id })}
            </label>
            <Input
              id={typed}
              value={confirm}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </div>
        )}
      </div>
      {failure !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" disabled={busy} onClick={onBack}>
          {t("remove.back")}
        </Button>
        <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button type="submit" variant="destructive" disabled={!ready || busy}>
          {busy ? t("remove.busy") : t("remove.confirm")}
        </Button>
      </div>
    </form>
  );
}
