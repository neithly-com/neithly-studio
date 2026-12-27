import { Dialog } from "@base-ui/react/dialog";
import { type ReactNode, useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  ConfirmActions,
  ConfirmHeading,
  Consequence,
  Consequences,
} from "#src/components/confirmation";
import { errorMessage, FormError } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Field, FieldLabel } from "#src/components/ui/field";
import { InlineCode } from "#src/components/ui/inline-code";
import { Input } from "#src/components/ui/input";

/**
 * A confirmation that waits for the name of what it touches, in one step: what changes, what
 * stays, then the name, where the place is a protected one (`asksName`). For a deletion of the tool itself, in two steps, `ConfirmDeletion`.
 */
export function TypedConfirmation({
  open,
  onClose,
  title,
  name,
  risk,
  tone = "lost",
  lostTitle,
  lost,
  kept,
  asksName = true,
  action,
  failureSaid = errorMessage,
  finalFocus,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** What is typed, with its capitals. */
  name: string;
  risk: "lost" | "warning";
  /** Whether something is lost, in red with a red button, or opened, in amber. */
  tone?: "lost" | "warning";
  lostTitle: string;
  lost: ReactNode | ReactNode[];
  /** What stays; nothing when it is not known. */
  kept?: ReactNode | ReactNode[];
  asksName?: boolean;
  action: ReactNode;
  /** A refusal keeps the dialog open and says why. */
  onConfirm: () => Promise<void> | void;
  /** What a refusal says, when it is more than the words of the API. */
  failureSaid?: (error: unknown) => string;
  /** What takes the focus once closed, when what opened it may be gone. */
  finalFocus?: Parameters<typeof DialogShell>[0]["finalFocus"];
}) {
  const { t } = useTranslation(["environments", "common", "shell"]);
  const id = useId();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const ready = !busy && (!asksName || typed === name);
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
      setFailure(failureSaid(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <DialogShell
      alert
      open={open}
      finalFocus={finalFocus}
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
          if (ready) void confirm();
        }}
      >
        <ConfirmHeading title={title} target={name} risk={risk} />
        <Consequences>
          <Consequence tone={tone} title={lostTitle}>
            {lost}
          </Consequence>
          {kept !== undefined && (
            <Consequence tone="kept" title={t("shell:confirmation.kept")}>
              {kept}
            </Consequence>
          )}
        </Consequences>
        {asksName && (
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
        )}
        {failure !== undefined && <FormError message={failure} />}
        <ConfirmActions>
          <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button
            type="submit"
            variant={tone === "lost" ? "destructive" : "default"}
            disabled={!ready}
          >
            {action}
          </Button>
        </ConfirmActions>
      </form>
    </DialogShell>
  );
}
