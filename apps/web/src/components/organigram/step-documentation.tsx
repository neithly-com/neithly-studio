import { stepDocOf } from "@repo/element-index";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { FormError } from "#src/components/form";
import type { MakeEdit, PartAt } from "#src/components/organigram/part-settings";
import { Field, FieldDescription, FieldLabel } from "#src/components/ui/field";
import { Textarea } from "#src/components/ui/textarea";

/**
 * The documentation of a step (#515): the comment lines above it in the code, written as typed once
 * the field is left. What the code says is read again at each reading of the file, so the Code
 * view and this field agree.
 */
export function StepDocumentation({
  path,
  text,
  part,
  disabled,
  onEdit,
}: {
  path: string;
  /** The text the outline was read in. */
  text: string;
  part: PartAt;
  disabled: boolean;
  onEdit: MakeEdit;
}) {
  const id = useId();
  let current = "";
  try {
    current = stepDocOf(path, text, part.at) ?? "";
  } catch {
    // A step the writer cannot place (a block of code): no field is offered.
    return null;
  }
  return <DocumentationField key={current} {...{ id, current, part, disabled, onEdit }} />;
}

function DocumentationField({
  id,
  current,
  part,
  disabled,
  onEdit,
}: {
  id: string;
  current: string;
  part: PartAt;
  disabled: boolean;
  onEdit: MakeEdit;
}) {
  const { t } = useTranslation("parts");
  const [draft, setDraft] = useState(current);
  const [failure, setFailure] = useState<string>();
  const leave = async () => {
    if (draft.trim() === current.trim()) return;
    setFailure(await onEdit({ kind: "doc", ...part, doc: draft.trim() }));
  };
  return (
    <Field className="gap-1">
      <FieldLabel htmlFor={id} className="text-xs text-muted-foreground">
        {t("settings.documentation")}
      </FieldLabel>
      <Textarea
        id={id}
        rows={3}
        value={draft}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void leave()}
      />
      <FieldDescription id={`${id}-hint`} className="text-xs">
        {t("settings.documentationHint")}
      </FieldDescription>
      {failure && <FormError message={failure} />}
    </Field>
  );
}
