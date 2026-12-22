import { columnDefaultOf, type DefaultKind, type TableColumn } from "@repo/element-index";
import { Check, Pencil } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { SettingField, usePendingChoice } from "#src/components/organigram/part-settings";
import { defaultChoicesOf } from "#src/components/table-columns";
import { FieldError } from "#src/components/ui/field";
import { IconButton } from "#src/components/ui/icon-button";
import { Select } from "#src/components/ui/select";
import { useCanWrite } from "#src/lib/rights";

// The default of a column in its cell (gardening test of 2026-12-15, K9; in place, #533): what a
// row takes when it gives none, typed or picked as its type takes it, as « Nouvelle table » does.
// The pencil turns what the cell says into its field, which gives it back once written. One written as code (an expression, a function of the app) has no button: the cell
// says it, the Code view changes it.

/** Writes the default of a column, none when left out: why it could not, or nothing. */
export type SetDefault = (value: string | boolean | undefined) => Promise<string | undefined>;

/** One of the defaults a column can take, or none, written when it is picked. */
function DefaultChoice({
  value,
  choices,
  disabled,
  onChoose,
}: {
  value: string;
  choices: readonly (readonly [string, string])[];
  disabled: boolean;
  onChoose: (value: string) => Promise<string | undefined>;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  const { choice, error, choose } = usePendingChoice(value, onChoose);
  return (
    <div className="flex flex-col gap-1" data-invalid={error ? true : undefined}>
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {t("value")}
      </label>
      <Select
        id={id}
        value={choice}
        disabled={disabled}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(changed) => choose(changed.target.value)}
      >
        <option value="">{t("default.none")}</option>
        {choices.map(([each, words]) => (
          <option key={each} value={each}>
            {words}
          </option>
        ))}
      </Select>
      <FieldError id={`${id}-error`} className="text-xs">
        {error}
      </FieldError>
    </div>
  );
}

/** A default as the writer takes it: `true` and `false` for a boolean, none for an empty field. */
const given = (kind: DefaultKind, value: string) =>
  value === "" ? undefined : kind === "boolean" ? value === "true" : value;

/**
 * What a column's default says, and the pencil that turns it into its field in the cell; the pencil
 * is none when the default is code.
 */
export function ColumnDefaultCell({
  column,
  said,
  mono,
  disabled,
  onDefault,
}: {
  column: TableColumn;
  said: string | undefined;
  mono: boolean;
  disabled: boolean;
  onDefault: SetDefault;
}) {
  const { t } = useTranslation("fields");
  const canWrite = useCanWrite();
  const [editing, setEditing] = useState(false);
  const now = columnDefaultOf(column);
  const write = async (next: string | boolean | undefined) => {
    const refused = await onDefault(next);
    if (refused === undefined) setEditing(false);
    return refused;
  };
  if (!now || !editing) {
    return (
      <div className="flex items-center justify-between gap-1">
        <span className={mono ? "font-mono" : undefined}>{said}</span>
        {now && canWrite && (
          <IconButton
            label={t("default.of", { name: column.name })}
            className="size-6 shrink-0"
            disabled={disabled}
            onClick={() => setEditing(true)}
          >
            <Pencil className="size-3.5" />
          </IconButton>
        )}
      </div>
    );
  }
  const { kind, value } = now;
  const choices = defaultChoicesOf(kind, column.values ?? []);
  return (
    <div className="flex items-start justify-between gap-1">
      <div className="min-w-0 flex-1">
        {choices ? (
          <DefaultChoice
            value={value ?? ""}
            choices={choices}
            disabled={disabled}
            onChoose={(next) => write(given(kind, next))}
          />
        ) : (
          <SettingField
            label={t("default.title", { name: column.name })}
            value={value}
            placeholder={t("default.none")}
            disabled={disabled}
            focused
            onCommit={(next) => write(given(kind, next))}
          />
        )}
      </div>
      <IconButton
        label={t("default.done", { name: column.name })}
        className="size-6 shrink-0"
        onClick={() => setEditing(false)}
      >
        <Check className="size-3.5" />
      </IconButton>
    </div>
  );
}
