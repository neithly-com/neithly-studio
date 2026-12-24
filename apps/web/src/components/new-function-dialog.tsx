import {
  checkNewFunction,
  createFunction,
  functionPathOf,
  type NewFunction,
  slugOf,
} from "@repo/element-index";
import { SquareFunction } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Drafts } from "#src/api/generated/api.schemas";
import { ElementFolderField, useElementFolder } from "#src/components/element-folder";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import { useMissingPieces } from "#src/components/missing-pieces";
import { useNearestModule, sourceOf } from "#src/components/new-element";
import { ElementDialog, useCreation, useFolderError } from "#src/components/new-element-dialog";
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
  const nameId = useId();
  const [typed, setTyped] = useState("");
  const creation = useCreation();
  const { tried, sending, failure } = creation;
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

  const folderError = useFolderError(elementFolder, placeProblem);

  const reset = () => {
    setTyped("");
    creation.reset();
    elementFolder.reset();
  };

  const submit = () =>
    creation.create({
      projectId,
      branch,
      drafts,
      pieces,
      path: modulePath,
      problem: placeProblem ?? problem,
      create: (beside) => createFunction(fn, beside),
      onMade: (made) => {
        reset();
        onCreated(made);
      },
    });

  // A name taken is said under its field, once.
  const shown = folderError ?? (tried && !takenBy ? problem : undefined) ?? failure;
  return (
    <ElementDialog
      icon={SquareFunction}
      title={t("function.title")}
      open={open}
      onOpenChange={(next) => {
        if (sending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
      // Its name first, the folder being filled: the folder first when it is still to choose.
      initialFocus={() => (sourceOf(folder) === undefined ? true : nameRef.current)}
      sending={sending}
      error={shown}
      disabled={takenBy !== undefined || placeProblem !== undefined || !module.data}
      onSubmit={() => void submit()}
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
    </ElementDialog>
  );
}
