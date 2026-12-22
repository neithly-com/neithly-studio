import { Dialog } from "@base-ui/react/dialog";
import {
  checkNewEvent,
  createEvent,
  eventNameOf,
  eventPathOf,
  isEventName,
  type NewEvent,
} from "@repo/element-index";
import { useQueryClient } from "@tanstack/react-query";
import { Zap } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Drafts } from "#src/api/generated/api.schemas";
import { ElementFolderField, useElementFolder } from "#src/components/element-folder";
import { type FieldRow, FieldRows, type FieldWords } from "#src/components/field-rows";
import { FormError } from "#src/components/form";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { pieceRefusal, useMissingPieces } from "#src/components/missing-pieces";
import { saveCreation, settledFile, useNearestModule, sourceOf } from "#src/components/new-element";
import { repositoryRefusal } from "#src/components/repository-settings";
import { Button } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { RequiredLabel } from "#src/components/ui/required-label";
import { i18n } from "#src/i18n/i18n";
import { fileName } from "#src/lib/editor/files";

// « Nouvel événement » (mockup V3-nouvel-element, lot 8 of the big test): its file in the folder
// `events/` of the one chosen, its payload from the fields given, and its declaration to the
// engine in the nearest module. Saved as drafts, all or none. Its name is drawn from its label,
// as the slug of a workflow from its name: « Commande créée » was taken for a name, said free,
// and refused on Créer only (test of 2026-12-13).

const PAYLOAD: FieldWords = {
  get title() {
    return i18n.t("creating:event.payload");
  },
  name: (place) => i18n.t("creating:event.fieldName", { place }),
  type: (row) => i18n.t("creating:event.fieldType", { row }),
  remove: (row) => i18n.t("creating:event.removeField", { row }),
  get add() {
    return i18n.t("creating:event.addField");
  },
};

export function NewEventDialog({
  projectId,
  branch,
  folder,
  drafts,
  open,
  onOpenChange,
  onCreated,
}: {
  projectId: string;
  branch: string;
  /** The folder chosen: the one last gone to in the explorer, or that of the file open. */
  folder: string;
  drafts: Drafts;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Made: the path of its file. */
  onCreated: (path: string) => void;
}) {
  const { t } = useTranslation(["creating", "common"]);
  const queryClient = useQueryClient();
  const labelId = useId();
  const nameId = useId();
  const [label, setLabel] = useState("");
  const [typedName, setTypedName] = useState<string>();
  const [rows, setRows] = useState<FieldRow[]>([]);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const elementFolder = useElementFolder({ projectId, branch, folder, drafts, open });
  const { place } = elementFolder;
  const nameRef = useRef<HTMLInputElement>(null);
  const pieces = useMissingPieces(projectId, branch, "engine", { enabled: open });

  const index = useIndexWithDrafts(projectId, branch, { enabled: open });
  const { entries, modulePath, module, placeProblem } = useNearestModule({
    projectId,
    branch,
    folder: place,
    drafts,
    open,
    nothing: t("event.nothing"),
  });

  const name = typedName ?? eventNameOf(label);
  const event: NewEvent = {
    folder: place,
    name: name.trim(),
    description: label.trim(),
    fields: rows.map((row) => ({
      name: row.name.trim(),
      type: row.type,
      ...(row.type === "enum" && { values: row.values }),
    })),
  };
  // The name alone, said as it is typed: the rest waits for Créer.
  const badName = event.name !== "" && !isEventName(event.name);
  const file = eventPathOf(event);
  const elements = index.data?.elements ?? [];
  // An event's name is the project's: two events of a name, and a workflow waits for either.
  const takenBy = elements.find(
    (element) => element.kind === "event" && element.name === event.name,
  );
  const problem =
    checkNewEvent(event) ??
    (takenBy ? t("nameTaken", { name: event.name, path: takenBy.path }) : undefined) ??
    ((entries ?? []).some((entry) => entry.path === file) ||
    elements.some((element) => element.path === file) ||
    drafts.drafts.some((draft) => draft.path === file)
      ? t("fileExists", { file: fileName(file) })
      : undefined);

  const reset = () => {
    setLabel("");
    setTypedName(undefined);
    setRows([]);
    setTried(false);
    setFailure(undefined);
    elementFolder.reset();
  };

  const submit = async (formEvent: FormEvent) => {
    formEvent.preventDefault();
    setTried(true);
    setFailure(undefined);
    if (placeProblem !== undefined || problem !== undefined || modulePath === undefined) return;
    setSending(true);
    try {
      // First: the files of the element are written over what the piece brings.
      try {
        await pieces.add();
      } catch (error) {
        setFailure(t("failed", { reason: pieceRefusal(error) }));
        return;
      }
      // Read again as it is now, once what its pane saves is saved.
      const settled = await settledFile(projectId, branch, modulePath);
      if ("failure" in settled) {
        setFailure(settled.failure);
        return;
      }
      if (!settled.shown) {
        setFailure(t("gone", { path: modulePath }));
        return;
      }
      const created = createEvent(event, { path: modulePath, text: settled.shown.text });
      if ("refused" in created) {
        setFailure(created.refused);
        return;
      }
      await saveCreation({
        projectId,
        branch,
        drafts,
        files: created.files,
        read: new Map([[modulePath, settled.shown]]),
        queryClient,
      });
      reset();
      onCreated(created.files[0]!.path);
    } catch (error) {
      setFailure(t("failed", { reason: repositoryRefusal(error) }));
    } finally {
      setSending(false);
    }
  };

  // A name taken or wrong is said under its field, once.
  const shown =
    (elementFolder.placed ? placeProblem : undefined) ??
    (elementFolder.noApplication ? t("pieces.noApi") : undefined) ??
    (elementFolder.failure !== undefined
      ? t("failed", { reason: repositoryRefusal(elementFolder.failure) })
      : undefined) ??
    (tried && !takenBy && !badName ? problem : undefined) ??
    failure;
  return (
    <DialogShell
      open={open}
      onOpenChange={(next, details) => {
        if (sending) return;
        // What is typed stays until « Annuler »: closed by Échap or a click beside it, the dialog
        // opens again as it was left (gardening test of 2026-12-14, J5).
        if (!next && details.reason === "close-press") reset();
        onOpenChange(next);
      }}
      placement="top"
      // Its name first, the folder being filled: the folder first when it is still to choose.
      initialFocus={() => (sourceOf(folder) === undefined ? true : nameRef.current)}
      className="flex w-[min(calc(100vw-2rem),36rem)] max-w-none flex-col gap-4 p-5"
    >
      <div className="flex items-start gap-3">
        <Zap aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-col gap-1">
          <Dialog.Title className="text-base font-semibold">{t("event.title")}</Dialog.Title>
        </div>
      </div>
      <form
        noValidate
        onSubmit={(formEvent) => void submit(formEvent)}
        className="flex flex-col gap-4"
      >
        <ElementFolderField folder={elementFolder} disabled={sending} />
        <Field>
          <RequiredLabel htmlFor={labelId}>{t("name")}</RequiredLabel>
          <Input
            id={labelId}
            ref={nameRef}
            value={label}
            required
            autoComplete="off"
            placeholder={t("event.labelExample")}
            onChange={(changed) => setLabel(changed.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={nameId}>{t("slug")}</FieldLabel>
          <Input
            id={nameId}
            value={name}
            className="font-mono"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("event.nameExample")}
            aria-invalid={takenBy !== undefined || badName}
            onChange={(changed) => setTypedName(changed.target.value)}
          />
          {takenBy ? (
            <FieldError>{t("nameOf", { file: fileName(takenBy.path) })}</FieldError>
          ) : (
            badName && <FieldError>{t("event.badName")}</FieldError>
          )}
        </Field>
        <FieldRows
          words={PAYLOAD}
          rows={rows}
          onRowsChange={setRows}
          // A field just added has no name yet: said on Créer, not before it is typed.
          onAdd={() => setTried(false)}
        />
        {pieces.note}
        <FormError message={shown} />
        <DialogActions className="mt-2">
          <Dialog.Close render={<Button variant="ghost" />} disabled={sending}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button
            type="submit"
            disabled={
              sending ||
              takenBy !== undefined ||
              badName ||
              placeProblem !== undefined ||
              !module.data
            }
          >
            {sending ? t("common:creating") : t("create")}
          </Button>
        </DialogActions>
      </form>
    </DialogShell>
  );
}
