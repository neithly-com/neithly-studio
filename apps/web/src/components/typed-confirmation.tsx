import { Dialog } from "@base-ui/react/dialog";
import { type ReactNode, useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  ConfirmActions,
  ConfirmHeading,
  Consequence,
  Consequences,
} from "#src/components/confirmation";
import { errorMessage } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Field, FieldLabel } from "#src/components/ui/field";
import { InlineCode } from "#src/components/ui/inline-code";
import { Input } from "#src/components/ui/input";

/**
 * A confirmation that waits for the name of what it touches, in one step: what changes, what
 * stays, then the name. For a deletion of the tool itself, in two steps, `ConfirmDeletion`.
 */
export function TypedConfirmation({
  open,
  onClose,
  title,
  name,
  risk,
  lostTitle,
  lost,
  kept,
  action,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** What is typed, with its capitals. */
  name: string;
  risk: "lost" | "warning";
  lostTitle: string;
  lost: ReactNode | ReactNode[];
  kept: ReactNode;
  action: ReactNode;
  /** A refusal keeps the dialog open and says why. */
  onConfirm: () => Promise<void> | void;
}) {
  const { t } = useTranslation(["environments", "common", "shell"]);
  const id = useId();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const close = () => {
    setTyped("");
    setFailure(undefined);
    onClose();
  };
  const confirm = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      await onConfirm();
      close();
    } catch (error) {
      setFailure(errorMessage(error as Error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <DialogShell
      alert
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) {
          close();
        }
      }}
      className="flex max-h-[calc(100dvh-2rem)] max-w-[27.5rem] flex-col p-5"
    >
      <form
        noValidate
        className="flex min-h-0 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          // In a portal, but React bubbles it through the tree: not to the form of the page.
          event.stopPropagation();
          if (typed === name && !busy) {
            void confirm();
          }
        }}
      >
        <ConfirmHeading title={title} target={name} risk={risk} />
        <Consequences>
          <Consequence tone="lost" title={lostTitle}>
            {lost}
          </Consequence>
          <Consequence tone="kept" title={t("shell:confirmation.kept")}>
            {kept}
          </Consequence>
        </Consequences>
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>
            <span>
              <Trans
                t={t}
                i18nKey="typed.label"
                values={{ name }}
                components={{ code: <InlineCode /> }}
              />
            </span>
          </FieldLabel>
          <Input
            id={`${id}-name`}
            value={typed}
            placeholder={name}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
          />
        </Field>
        {failure !== undefined && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}
        <ConfirmActions>
          <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button type="submit" variant="destructive" disabled={typed !== name || busy}>
            {action}
          </Button>
        </ConfirmActions>
      </form>
    </DialogShell>
  );
}
