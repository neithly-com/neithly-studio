import { Popover } from "@base-ui/react/popover";
import type { TableColumn, TableReference } from "@repo/element-index";
import { canIgnoreCase, isSqlName } from "@repo/element-index";
import { BookText, Ellipsis } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

import { columnChipsOf } from "#src/components/column-constraints";
import { ColumnDefaultCell, type SetDefault } from "#src/components/column-default";
import { type ColumnOption, ColumnOptions } from "#src/components/column-options";
import { type ColumnTypeChoice, ColumnTypeButton } from "#src/components/column-type";
import { Chips } from "#src/components/field-chips";
import { TableDocumentation } from "#src/components/table-documentation";
import { Cell, RowHead } from "#src/components/table/cells";
import { IconButton, RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { Tooltip } from "#src/components/ui/tooltip";
import { ValueChip } from "#src/components/ui/value-chip";
import { i18n } from "#src/i18n/i18n";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

/** A string literal's value: `"prévu"` is prévu. */
function stringOf(code: string) {
  if (!code.startsWith('"')) return undefined;
  try {
    const value: unknown = JSON.parse(code);
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** What a row takes when it gives none: in words, a value as it reads, or code as written. */
function defaultOf(column: TableColumn): { said: string; code?: boolean } | undefined {
  const given = column.default;
  if (given !== undefined) {
    if (given.startsWith("sql`")) return { said: i18n.t("fields:default.madeByDatabase") };
    if (given === "true") return { said: i18n.t("fields:default.yes") };
    if (given === "false") return { said: i18n.t("fields:default.no") };
    const text = stringOf(given);
    return text === undefined ? { said: given, code: true } : { said: text };
  }
  if (column.defaultNow) return { said: i18n.t("fields:default.writeTime") };
  return column.filled ? { said: i18n.t("fields:default.filledByDatabase") } : undefined;
}

/** A column of the table: its name written when the field is left or on Entrée, Échap undoing it. */
export function ColumnLine({
  narrow,
  column,
  type,
  disabled,
  nameLocked,
  onRename,
  onToggle,
  onRemove,
  onType,
  tables,
  onDocument,
  onDefault,
  defaultDisabled,
  constraints,
}: {
  narrow: boolean;
  column: TableColumn;
  type: string;
  disabled: boolean;
  /** Its name field is not written now: its own gesture is queued, so a write under way keeps it live. */
  nameLocked: boolean;
  onRename: (name: string) => Promise<string | undefined>;
  onToggle: (option: ColumnOption["key"], on: boolean) => void;
  onRemove: () => Promise<string | undefined>;
  onType: (choice: ColumnTypeChoice) => Promise<string | undefined>;
  /** The tables a relation can point at. */
  tables: readonly TableReference[];
  /** Writes its display name and its documentation. */
  onDocument: (next: { label?: string; doc?: string }) => Promise<string | undefined>;
  onDefault: SetDefault;
  /** Its default is not written now. Not while another change is sent: its field says its own. */
  defaultDisabled: boolean;
  /** The button of its constraints; none for the key. */
  constraints: ReactNode;
}) {
  const { t } = useTranslation("fields");
  const canWrite = useCanWrite();
  const [name, setName] = useState(column.name);
  const [wasName, setWasName] = useState(column.name);
  if (column.name !== wasName) {
    setWasName(column.name);
    setName(column.name);
  }
  const key = column.primaryKey === true;
  const keyNote = t("column.key");

  const rename = async () => {
    const next = name.trim();
    if (next === column.name) return;
    // A name a column cannot take goes back at once: the field said nothing was written.
    if (!isSqlName(next)) {
      setName(column.name);
      return;
    }
    if ((await onRename(next)) !== undefined) setName(column.name);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setName(column.name);
    }
  };
  const pad = narrow ? "px-2" : "px-3";
  const fill = defaultOf(column);
  const options: ColumnOption[] = [
    { key: "optional", label: t("options.optional"), on: !column.notNull },
    // What makes a list unique is its elements, which the column cannot say.
    ...(column.array
      ? []
      : [{ key: "unique" as const, label: t("options.unique"), on: column.unique === true }]),
    // Only a text can ignore letter case, and only once it is unique.
    ...(canIgnoreCase(column)
      ? [
          {
            key: "ignoreCase" as const,
            label: t("options.ignoreCase"),
            on: column.unique === true && column.ignoreCase === true,
            unavailable: column.unique === true ? undefined : t("options.onlyWithUnique"),
          },
        ]
      : []),
    {
      key: "private",
      label: t("options.private"),
      on: column.private === true,
      title: t("options.privateHint"),
    },
  ];
  const [documenting, setDocumenting] = useState(false);
  // What it says of itself: a reader has nothing to open when it says nothing.
  const documentationButton = (canWrite ||
    column.label !== undefined ||
    column.doc !== undefined) && (
    <IconButton
      type="button"
      label={t("tableDoc.open", { name: column.name })}
      aria-expanded={documenting}
      onClick={() => setDocumenting(!documenting)}
    >
      <BookText aria-hidden />
    </IconButton>
  );
  const removeButton = canWrite && !key && (
    <RemoveButton
      type="button"
      label={t("column.remove", { name: column.name })}
      disabled={disabled}
      onClick={() => void onRemove()}
    />
  );
  return (
    <>
      <tr>
        {/* In sight while the rest scrolls: whose constraints these are. */}
        <RowHead className="px-2 py-1">
          <Input
            variant="inline"
            value={name}
            className={cn("w-full font-mono", narrow ? "min-w-24" : "min-w-32")}
            autoComplete="off"
            spellCheck={false}
            aria-label={t("column.name", { name: column.name })}
            disabled={nameLocked || key}
            title={key ? keyNote : undefined}
            onChange={(changed) => setName(changed.target.value)}
            onBlur={() => void rename()}
            onKeyDown={onKeyDown}
          />
          {column.label !== undefined && (
            <span className="block px-2 text-xs text-muted-foreground">{column.label}</span>
          )}
        </RowHead>
        <Cell className={cn("py-1 whitespace-nowrap", pad)}>
          <div className="flex items-center justify-between gap-1">
            <span>
              {type}
              {column.values && (
                <span className="mt-1 flex flex-wrap gap-1">
                  {column.values.map((value) => (
                    <ValueChip key={value}>{value}</ValueChip>
                  ))}
                </span>
              )}
            </span>
            {/* The key, and a list of values of Postgres, stay the code's. */}
            {canWrite && !key && !column.array && (
              <ColumnTypeButton
                column={column}
                tables={tables}
                disabled={defaultDisabled}
                onType={onType}
              />
            )}
          </div>
        </Cell>
        <Cell className={cn("py-1", pad, !narrow && "min-w-40")}>
          {key ? (
            <Tooltip content={keyNote}>
              <span className="inline-flex h-6 items-center rounded-md border bg-muted px-1.5 text-xs whitespace-nowrap text-muted-foreground">
                {t("options.primaryKey")}
              </span>
            </Tooltip>
          ) : (
            <ColumnOptions
              name={column.name}
              options={options}
              disabled={disabled}
              onToggle={onToggle}
            >
              <Chips chips={columnChipsOf(column)} />
            </ColumnOptions>
          )}
        </Cell>
        <Cell className={cn("py-1 text-xs text-muted-foreground", pad, !narrow && "min-w-24")}>
          <ColumnDefaultCell
            column={column}
            said={fill?.said}
            mono={fill?.code === true}
            disabled={defaultDisabled}
            onDefault={onDefault}
          />
        </Cell>
        <Cell className="px-1 py-1">
          {narrow && (constraints || documentationButton || removeButton) ? (
            // A narrow card holds no row of buttons: they are one menu, which keeps their names.
            <PopoverRoot>
              <Popover.Trigger
                render={
                  <IconButton label={t("table.actions", { name: column.name })}>
                    <Ellipsis aria-hidden />
                  </IconButton>
                }
              />
              <PopoverPopup
                label={t("table.actions", { name: column.name })}
                className="flex items-center gap-1 p-1"
              >
                {constraints}
                {documentationButton}
                {removeButton}
              </PopoverPopup>
            </PopoverRoot>
          ) : (
            <div className="flex items-center">
              {constraints}
              {documentationButton}
              {removeButton}
            </div>
          )}
        </Cell>
      </tr>
      {documenting && (
        <tr>
          <Cell colSpan={5} className="px-3 pb-2">
            <TableDocumentation
              subject={column.name}
              label={column.label}
              doc={column.doc}
              disabled={disabled}
              onSave={onDocument}
            />
          </Cell>
        </tr>
      )}
    </>
  );
}
