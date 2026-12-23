import { Dialog } from "@base-ui/react/dialog";
import {
  checkNewFunction,
  createFunction,
  functionPathOf,
  type NewFunction,
  slugOf,
} from "@repo/element-index";
import { useQueryClient } from "@tanstack/react-query";
import { SquareFunction } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Drafts } from "#src/api/generated/api.schemas";
import { ElementFolderField, useElementFolder } from "#src/components/element-folder";
import { FormError } from "#src/components/form";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { pieceRefusal, useMissingPieces } from "#src/components/missing-pieces";
import { saveCreation, settledFile, useNearestModule, sourceOf } from "#src/components/new-element";
import { repositoryRefusal } from "#src/components/repository-settings";
import { Button } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { Field, FieldError } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { RequiredLabel } from "#src/components/ui/required-label";
import { fileName } from "#src/lib/editor/files";

// « Nouvelle fonction » (mockup V3-nouvel-element, lot 8 of the big test): its file in the folder
// `functions/` of the one chosen, a class of steps (ADR 0023) with a first one, empty, and the
// class in the providers of the nearest module, where the workflows of that module find it.
// Saved as drafts, all or none.

/** The name as it is typed: a slug, with the hyphen of a word still to come. */
const slugTyped = (text: string) => {
  const slug = slugOf(text);
  return slug !== "" && /[^a-z0-9]$/i.test(text) ? `${slug}-` : slug;
};

export function NewFunctionDialog({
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
  const nameId = useId();
  const [typed, setTyped] = useState("");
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
    nothing: t("function.nothing"),
  });

  const fn: NewFunction = { folder: place, slug: slugOf(typed) };
  const file = functionPathOf(fn);
  const elements = index.data?.elements ?? [];
  // The keys of its steps start with its slug: two functions of a slug would share them.
  const takenBy = elements.find(
    (element) => element.kind === "function" && element.slug === fn.slug,
  );
  const problem =
    checkNewFunction(fn) ??
    (takenBy ? t("nameTaken", { name: fn.slug, path: takenBy.path }) : undefined) ??
    ((entries ?? []).some((entry) => entry.path === file) ||
    elements.some((element) => element.path === file) ||
    drafts.drafts.some((draft) => draft.path === file)
      ? t("fileExists", { file: fileName(file) })
      : undefined);

  const reset = () => {
    setTyped("");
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
      const created = createFunction(fn, { path: modulePath, text: settled.shown.text });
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

  // A name taken is said under its field, once.
  const shown =
    (elementFolder.placed ? placeProblem : undefined) ??
    (elementFolder.noApplication ? t("pieces.noApi") : undefined) ??
    (elementFolder.failure !== undefined
      ? t("failed", { reason: repositoryRefusal(elementFolder.failure) })
      : undefined) ??
    (tried && !takenBy ? problem : undefined) ??
    failure;
  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (sending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
      placement="top"
      // Its name first, the folder being filled: the folder first when it is still to choose.
      initialFocus={() => (sourceOf(folder) === undefined ? true : nameRef.current)}
      className="flex w-[min(calc(100vw-2rem),36rem)] max-w-none flex-col gap-4 p-5"
    >
      <div className="flex items-start gap-3">
        <SquareFunction aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-col gap-1">
          <Dialog.Title className="text-base font-semibold">{t("function.title")}</Dialog.Title>
        </div>
      </div>
      <form
        noValidate
        onSubmit={(formEvent) => void submit(formEvent)}
        className="flex flex-col gap-4"
      >
        <ElementFolderField folder={elementFolder} disabled={sending} />
        <Field>
          <RequiredLabel htmlFor={nameId}>{t("name")}</RequiredLabel>
          <Input
            id={nameId}
            ref={nameRef}
            value={typed}
            required
            className="font-mono"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("function.nameExample")}
            aria-invalid={takenBy !== undefined}
            onChange={(changed) => setTyped(slugTyped(changed.target.value))}
          />
          {takenBy && <FieldError>{t("nameOf", { file: fileName(takenBy.path) })}</FieldError>}
        </Field>
        {pieces.note}
        <FormError message={shown} />
        <DialogActions className="mt-2">
          <Dialog.Close render={<Button variant="ghost" />} disabled={sending}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button
            type="submit"
            disabled={
              sending || takenBy !== undefined || placeProblem !== undefined || !module.data
            }
          >
            {sending ? t("common:creating") : t("create")}
          </Button>
        </DialogActions>
      </form>
    </DialogShell>
  );
}
