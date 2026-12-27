import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Field, FieldError, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { sentenceLink } from "#src/components/ui/text-link";

/**
 * The slug of a new element, which follows its name: a grey line under it, « Identifiant : x ·
 * Modifier », and the field only once « Modifier » is pressed, or when what it holds is refused
 * (a slug taken, a bad one): then the field and its error show themselves.
 */
export function DerivedSlugField({
  value,
  onChange,
  invalid = false,
  error,
  placeholder,
}: {
  /** The slug as it stands: the one derived from the name, or the one typed. */
  value: string;
  onChange: (typed: string) => void;
  invalid?: boolean;
  error?: string | undefined;
  placeholder?: string | undefined;
}) {
  const { t } = useTranslation("creating");
  const id = useId();
  const [editing, setEditing] = useState(false);
  if (!editing && !invalid) {
    return (
      <p className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-muted-foreground">
        <span>
          {t("slugLine")} <code className="font-mono">{value || "…"}</code>
        </span>
        <button type="button" className={sentenceLink} onClick={() => setEditing(true)}>
          {t("slugEdit")}
        </button>
      </p>
    );
  }
  return (
    <Field>
      <FieldLabel htmlFor={id}>{t("slug")}</FieldLabel>
      <Input
        id={id}
        value={value}
        className="font-mono"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        aria-invalid={invalid}
        autoFocus={editing}
        onChange={(changed) => onChange(changed.target.value)}
      />
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}
