import { Dialog } from "@base-ui/react/dialog";
import { History, ShieldCheck, Trash2 } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { ConfirmActions, ConfirmHeading, Consequences } from "#src/components/confirmation";
import { type FoldGroup, FoldList } from "#src/components/fold-list";
import { errorMessage, FormError } from "#src/components/form";
import { TypeAllHint } from "#src/components/type-all-hint";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { i18n } from "#src/i18n/i18n";

/** How to type a name exactly: with its capitals, said, since the test is case-sensitive. */
function typeHint(name: string) {
  const capitals = name.match(/\p{Lu}/gu)?.length ?? 0;
  return capitals === 0
    ? i18n.t("shell:confirmDeletion.hint", { name })
    : i18n.t("shell:confirmDeletion.hintCapitals", { name, count: capitals });
}

/**
 * The red of a destructive button on a dialog, a little lighter in the dark theme: on the surface
 * of a dialog, the usual tint leaves its text at 4.49:1.
 */
const onDialog = "dark:bg-destructive/15 dark:hover:bg-destructive/25";

/** One line of what a deletion takes: what it is, and a few words on it. */
export type DeletionLine = { name: string; note?: string };

const linesOf = (lines: readonly DeletionLine[]) =>
  lines.map((line, index) => ({ key: String(index), ...line }));

/**
 * A deletion asked twice, as GitHub does: first what the tool will forget, then the name typed
 * exactly, case included. Cancelled, the focus goes back to the button that opened it; done, the
 * page that follows gives it to its heading. A 404 is the caller's: it counts as deleted.
 */
export function ConfirmDeletion({
  kind,
  name,
  deletes = [],
  forgets,
  keeps,
  again,
  label,
  triggerLabel,
  triggerVariant = "destructive",
  focusAfter,
  onDelete,
}: {
  /** What is deleted: each kind has its sentences, « Supprimer le projet X ? ». */
  kind: "project" | "application";
  name: string;
  /** What is gone for good, one item each, said first: none when nothing is. */
  deletes?: DeletionLine[];
  /** What the tool forgets, one item each. */
  forgets: DeletionLine[];
  /** What stays where it is. */
  keeps: DeletionLine;
  /** What making it again takes, said once under what the tool forgets. */
  again?: ReactNode;
  /** The button that opens it: « Supprimer l'environnement… ». */
  label: string;
  /** Its accessible name, when several such buttons share a page: it starts with `label`. */
  triggerLabel?: string;
  triggerVariant?: "destructive" | "ghost";
  /**
   * What takes the focus once deleted, when the page stays (the list an application leaves);
   * otherwise the page that follows gives it to its heading.
   */
  focusAfter?: RefObject<HTMLElement | null>;
  onDelete: () => Promise<void>;
}) {
  const { t } = useTranslation(["shell", "common"]);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const deleted = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const exact = typed === name;

  useEffect(() => {
    if (open && step === 2) {
      field.current?.focus();
    }
  }, [open, step]);

  const close = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setStep(1);
      setTyped("");
      setFailure(undefined);
    }
  };

  const remove = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      await onDelete();
      deleted.current = true;
      setOpen(false);
      if (focusAfter) {
        // Once the dialog is gone, with what held it, perhaps: after this frame.
        requestAnimationFrame(() => focusAfter.current?.focus());
      }
    } catch (error) {
      setFailure(t("confirmDeletion.failed", { reason: errorMessage(error) }));
    } finally {
      setBusy(false);
    }
  };

  const title = t(`confirmDeletion.${kind}.title`, { name });
  const groups: FoldGroup[] = [
    {
      id: "deletes",
      label: t("confirmDeletion.groupDeletes"),
      icon: Trash2,
      color: "red",
      items: linesOf(deletes),
    },
    {
      id: "forgets",
      label: t("confirmDeletion.groupForgets"),
      icon: History,
      color: "amber",
      foot: again,
      items: linesOf(forgets),
    },
    {
      id: "kept",
      label: t("confirmDeletion.groupKept"),
      icon: ShieldCheck,
      color: "green",
      items: linesOf([keeps]),
    },
  ];
  return (
    <>
      <Button variant={triggerVariant} aria-label={triggerLabel} onClick={() => close(true)}>
        {label}
      </Button>
      <DialogShell
        alert
        open={open}
        onOpenChange={(next) => {
          // Not while it deletes: the answer decides where the page goes.
          if (!busy) {
            close(next);
          }
        }}
        // Its buttons stay on a low screen, such as a phone on its side: what it says scrolls.
        className="flex max-h-[calc(100dvh-2rem)] max-w-[27.5rem] flex-col p-5"
        // Done, the page that follows gives the focus to its heading.
        finalFocus={() => !deleted.current}
      >
        <div className="flex min-h-0 flex-col gap-4">
          <ConfirmHeading
            plain
            title={title}
            target={name}
            step={t("confirmDeletion.step", { step })}
          />
          {step === 1 ? (
            <>
              <Consequences>
                <FoldList groups={groups} />
              </Consequences>
              <ConfirmActions>
                <Dialog.Close render={<Button variant="ghost" />}>
                  {t("common:actions.cancel")}
                </Dialog.Close>
                <Button variant="destructive" className={onDialog} onClick={() => setStep(2)}>
                  {t("confirmDeletion.want", { name })}
                </Button>
              </ConfirmActions>
            </>
          ) : (
            <form
              noValidate
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                // The dialog is in a portal, but React bubbles its events through the tree: not
                // to a form the trigger sits in (the row of an application, which would save).
                event.stopPropagation();
                if (exact && !busy) {
                  void remove();
                }
              }}
            >
              <Dialog.Description className="text-sm">
                <Trans
                  t={t}
                  i18nKey={`confirmDeletion.${kind}.type`}
                  values={{ name }}
                  components={{ b: <strong className="font-semibold" /> }}
                />
              </Dialog.Description>
              <Field>
                <FieldLabel htmlFor={`${id}-name`}>{t(`confirmDeletion.${kind}.field`)}</FieldLabel>
                <Input
                  ref={field}
                  id={`${id}-name`}
                  value={typed}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby={`${id}-hint`}
                  onChange={(event) => setTyped(event.target.value)}
                />
                <FieldDescription id={`${id}-hint`}>{typeHint(name)}</FieldDescription>
              </Field>
              {failure !== undefined && <FormError message={failure} />}
              <ConfirmActions>
                <Dialog.Close render={<Button variant="ghost" />} disabled={busy}>
                  {t("common:actions.cancel")}
                </Dialog.Close>
                <Button
                  type="submit"
                  variant="destructive"
                  className={onDialog}
                  disabled={!exact || busy}
                >
                  {t("confirmDeletion.delete", { name })}
                </Button>
              </ConfirmActions>
              <TypeAllHint done={exact}>{t("confirmDeletion.typeAll")}</TypeAllHint>
            </form>
          )}
        </div>
      </DialogShell>
    </>
  );
}
