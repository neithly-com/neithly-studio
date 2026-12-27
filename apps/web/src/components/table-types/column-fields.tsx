import type { TableColumn } from "@repo/element-index";
import { isSqlName } from "@repo/element-index";
import { useTranslation } from "react-i18next";

import { kindWords } from "#src/components/table-types/table-types";
import { Combobox } from "#src/components/ui/combobox";
import { Input } from "#src/components/ui/input";

/** A column of the table, those of another kind greyed out with theirs, or a new one. */
export function ColumnPick({
  label,
  columns,
  able,
  value,
  creates,
  optional = false,
  disabled,
  onChange,
}: {
  label: string;
  columns: readonly TableColumn[];
  able: (column: TableColumn) => boolean;
  /** Undefined while nothing is chosen; the empty text is none. */
  value: string | undefined;
  /** The name a new column takes, where one can be made. */
  creates?: string;
  optional?: boolean;
  disabled: boolean;
  onChange: (name: string) => void;
}) {
  const { t } = useTranslation("tableTypes");
  const isNew = value !== undefined && value !== "" && !columns.some(({ name }) => name === value);
  const created = isNew ? value : creates;
  return (
    <Combobox
      aria-label={label}
      mono={value !== undefined && value !== ""}
      placeholder={t("choose")}
      wrapperClassName="w-full"
      disabled={disabled}
      value={value ?? "?"}
      options={[
        ...(optional ? [{ value: "", label: t("noColumn") }] : []),
        ...columns.map((column) => ({
          value: column.name,
          hint: kindWords(column.type),
          disabled: !able(column) && column.name !== value,
        })),
        ...(created === undefined ? [] : [{ value: created, hint: t("toCreate") }]),
      ]}
      onValueChange={onChange}
    />
  );
}

/** The name of a column to create, in a table to create. */
export function NewName({
  label,
  value,
  optional,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  optional: boolean;
  disabled: boolean;
  onChange: (name: string) => void;
}) {
  const { t } = useTranslation("tableTypes");
  const wrong = value === "" ? !optional : !isSqlName(value);
  return (
    <>
      <Input
        aria-label={label}
        aria-invalid={wrong}
        className="font-mono"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value.trim())}
      />
      {wrong && (
        <p role="alert" className="pt-1.5 text-xs text-destructive">
          {t("badName")}
        </p>
      )}
    </>
  );
}
