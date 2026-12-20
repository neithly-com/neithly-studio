import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { getListDraftsQueryKey, getReadDraftQueryKey, saveDrafts } from "#src/api/generated/api";
import type { Drafts } from "#src/api/generated/api.schemas";
import { pagePathOf, pageTextOf } from "#src/components/documentation/pages";
import { FormError } from "#src/components/form";
import { repositoryRefusal } from "#src/components/repository-settings";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";

/**
 * « Nouvelle page » of the documentation (#566): a title, which names its file in `docs/` and is
 * its heading, saved as a draft until the commit; the page opens once written.
 */
export function NewPageDialog({
  projectId,
  branch,
  drafts,
  taken,
  open,
  onOpenChange,
  onCreated,
}: {
  projectId: string;
  branch: string;
  drafts: Drafts;
  /** The files of the branch, drafts included: a page never takes the name of one. */
  taken: ReadonlySet<string>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (path: string) => void;
}) {
  const { t } = useTranslation(["creating", "common"]);
  const queryClient = useQueryClient();
  const id = useId();
  const [title, setTitle] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [tried, setTried] = useState(false);
  const path = pagePathOf(title);
  const refusal =
    path === undefined
      ? t("page.noName")
      : taken.has(path)
        ? t("fileExists", { file: path })
        : undefined;

  const submit = async (formEvent: FormEvent) => {
    formEvent.preventDefault();
    setTried(true);
    setFailure(undefined);
    if (refusal !== undefined || path === undefined) return;
    setSending(true);
    try {
      const saved = await saveDrafts(projectId, {
        branch,
        drafts: [{ path, content: pageTextOf(title), base: drafts.head, baseSha: null }],
      });
      for (const draft of saved.drafts) {
        queryClient.setQueryData(
          getReadDraftQueryKey(projectId, { branch, path: draft.path }),
          draft,
        );
      }
      await queryClient.invalidateQueries({
        queryKey: getListDraftsQueryKey(projectId, { branch }),
      });
      setTitle("");
      setTried(false);
      onCreated(path);
    } catch (error) {
      setFailure(t("failed", { reason: repositoryRefusal(error) }));
    } finally {
      setSending(false);
    }
  };

  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (sending) return;
        if (!next) {
          setFailure(undefined);
          setTried(false);
        }
        onOpenChange(next);
      }}
      className="flex w-[min(calc(100vw-2rem),32rem)] max-w-none flex-col gap-4 p-5"
    >
      <div className="flex items-start gap-3">
        <BookOpen aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-col gap-1">
          <Dialog.Title className="text-base font-semibold">{t("page.title")}</Dialog.Title>
          <Dialog.Description className="text-sm text-muted-foreground">
            {t("asDraft")}
          </Dialog.Description>
        </div>
      </div>
      <form
        noValidate
        onSubmit={(formEvent) => void submit(formEvent)}
        className="flex flex-col gap-4"
      >
        <Field>
          <FieldLabel htmlFor={id}>{t("page.label")}</FieldLabel>
          <Input
            id={id}
            value={title}
            autoFocus
            aria-describedby={`${id}-hint`}
            aria-invalid={tried && refusal !== undefined}
            onChange={(event) => setTitle(event.target.value)}
          />
          <FieldDescription id={`${id}-hint`}>
            {path === undefined ? (
              t("page.hint")
            ) : (
              <Trans
                t={t}
                i18nKey="page.file"
                values={{ path }}
                components={{ code: <code className="font-mono break-all" /> }}
              />
            )}
          </FieldDescription>
        </Field>
        <FormError message={(tried ? refusal : undefined) ?? failure} />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Dialog.Close render={<Button variant="ghost" />} disabled={sending}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button type="submit" disabled={sending}>
            {sending ? t("common:creating") : t("page.create")}
          </Button>
        </div>
      </form>
    </DialogShell>
  );
}
