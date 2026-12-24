import type { Edit } from "@repo/element-index";
import { Code } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type {
  CompleteAt,
  DiagnoseAt,
  Place,
} from "#src/components/organigram/expression-completion";
import { ExpressionField } from "#src/components/organigram/expression-field";
import { type MakeEdit, useCommit } from "#src/components/organigram/part-settings";
import { Button } from "#src/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "#src/components/ui/field";

// The code of a block of code in its drawer (lot 8 of the big test): in the colours of the
// editor, and written in its place when it changes, its lines at the indentation of the block
// (`blockCode` and the `code` edit of the writer). A block of code holds lines: Entrée starts one,
// and Ctrl Entrée writes, as leaving the field does. Échap puts the code back, then closes the
// drawer. Read only, it stays a field, read in full and reached with the keyboard, as values are.

/** How long the typing pauses before the code is read. */
const TYPING_PAUSE_MS = 500;

/** The code of a block, which the drawer writes. */
export function CodeBlockField({
  current,
  editOf,
  disabled,
  onEdit,
  onOpen,
  place,
  completeAt,
  diagnoseAt,
}: {
  /** Its code, as its drawer shows it: `blockCode`. */
  current: string;
  /** The edit that writes the code typed. */
  editOf: (code: string) => Edit;
  /** A protected branch, a generated file, a merge on its way: nothing is written. */
  disabled: boolean;
  onEdit: MakeEdit;
  /** Opens the code in the editor, at this block: the way to a longer view than the drawer's. */
  onOpen?: (() => void) | undefined;
  /** Where the code goes in the file, as the writer would write it: what TypeScript is asked about. */
  place?: Place | undefined;
  /** What TypeScript proposes, and what it refuses, in the code: none, a plain field. */
  completeAt?: CompleteAt | undefined;
  diagnoseAt?: DiagnoseAt | undefined;
}) {
  const { t } = useTranslation("parts");
  const id = useId();
  const [draft, setDraft] = useState(current);
  const { error, setError, commit, putBack, fieldProps } = useCommit<string>({
    current,
    disabled,
    onCommit: (code) => onEdit(editOf(code)),
    onSync: (reading, typedSince) =>
      setDraft((now) => (reading && typedSince(now) ? now : current)),
  });
  const field = fieldProps(id, !disabled);
  // What is typed is read after a pause, as the writer will read it on leaving the field, then by
  // TypeScript: the error shows under the field before anything is written.
  useEffect(() => {
    if (disabled || !diagnoseAt || !place || draft === current || draft.trim() === "") return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setError(await diagnoseAt?.(place!)(draft, controller.signal));
    }, TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `place` and `setError` are new at each render, and the reading depends only on what is typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, current, disabled, diagnoseAt]);
  return (
    <Field data-invalid={error ? true : undefined} className="gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FieldLabel htmlFor={id} className="text-xs text-muted-foreground">
          {t("kinds.block")}
        </FieldLabel>
        {onOpen && (
          <Button variant="outline" size="xs" onClick={onOpen}>
            <Code aria-hidden /> {t("codeOpen")}
          </Button>
        )}
      </div>
      <ExpressionField
        {...field}
        id={id}
        label={t("kinds.block")}
        value={draft}
        statements
        complete={place ? completeAt?.(place) : undefined}
        readOnly={disabled || field.readOnly}
        onValue={(next) => {
          setDraft(next);
          setError(undefined);
        }}
        // The key of a write is the code itself, as `current` is.
        onBlur={() => commit(draft, draft)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            commit(draft, draft);
          } else if (event.key === "Escape" && draft !== current) {
            // The first Échap puts the code back; the next closes the drawer.
            event.preventDefault();
            event.stopPropagation();
            putBack();
          }
        }}
      />
      {!disabled && (
        <FieldDescription id={`${id}-hint`} className="text-xs">
          {t("codeHint")}
        </FieldDescription>
      )}
      <FieldError id={`${id}-error`} className="text-xs">
        {error}
      </FieldError>
    </Field>
  );
}
