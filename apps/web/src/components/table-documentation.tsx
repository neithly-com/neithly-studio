import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Input } from "#src/components/ui/input";
import { Textarea } from "#src/components/ui/textarea";

/**
 * The display name and the documentation of a table or of a column (#531): written as comment
 * lines above it in the code, each saved when its field is left. The fields come back to what the
 * code says when it changes under them.
 */
export function TableDocumentation({
  subject,
  label,
  doc,
  disabled,
  onSave,
}: {
  /** What it is for, said in the names of its fields: the table or the column. */
  subject: string;
  label: string | undefined;
  doc: string | undefined;
  disabled: boolean;
  /** Writes both; says why it could not be. */
  onSave: (next: { label?: string; doc?: string }) => Promise<string | undefined>;
}) {
  const { t } = useTranslation("fields");
  const [draft, setDraft] = useState({ label: label ?? "", doc: doc ?? "" });
  const [was, setWas] = useState({ label, doc });
  if (was.label !== label || was.doc !== doc) {
    setWas({ label, doc });
    setDraft({ label: label ?? "", doc: doc ?? "" });
  }
  const save = async (next: { label: string; doc: string }) => {
    if (next.label === (label ?? "") && next.doc === (doc ?? "")) return;
    const why = await onSave({
      ...(next.label.trim() === "" ? {} : { label: next.label }),
      ...(next.doc.trim() === "" ? {} : { doc: next.doc }),
    });
    if (why !== undefined) setDraft({ label: label ?? "", doc: doc ?? "" });
  };
  return (
    <div className="flex flex-col gap-2">
      <Input
        value={draft.label}
        placeholder={t("tableDoc.label")}
        aria-label={t("tableDoc.labelOf", { name: subject })}
        disabled={disabled}
        onChange={(event) => setDraft({ ...draft, label: event.target.value })}
        onBlur={() => void save(draft)}
      />
      <Textarea
        rows={2}
        value={draft.doc}
        placeholder={t("tableDoc.doc")}
        aria-label={t("tableDoc.docOf", { name: subject })}
        disabled={disabled}
        onChange={(event) => setDraft({ ...draft, doc: event.target.value })}
        onBlur={() => void save(draft)}
      />
    </div>
  );
}
