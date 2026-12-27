import { Popover } from "@base-ui/react/popover";
import type { IndexedTable, TableColumn, TableEdit, TableReference } from "@repo/element-index";
import { canIgnoreCase, isSqlName } from "@repo/element-index";
import type { OldVersionColumn } from "@repo/schemas";
import { BookText, Ellipsis, Plus } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation, Trans } from "react-i18next";

import {
  ColumnConstraintsButton,
  columnChipsOf,
  columnConstrainable,
} from "#src/components/column-constraints";
import { ColumnDefaultCell, type SetDefault } from "#src/components/column-default";
import { type ColumnOption, ColumnOptions } from "#src/components/column-options";
import { type ColumnTypeChoice, ColumnTypeButton, TYPE_NAMES } from "#src/components/column-type";
import { Chips } from "#src/components/field-table";
import { FormError } from "#src/components/form";
import { TableDocumentation } from "#src/components/table-documentation";
import { TableIndexes } from "#src/components/table-indexes";
import { TableRowChecks } from "#src/components/table-row-checks";
import { Button } from "#src/components/ui/button";
import { IconButton, RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { Tooltip } from "#src/components/ui/tooltip";
import { ValueChip } from "#src/components/ui/value-chip";
import { WritersOnly } from "#src/components/writers-only";
import { i18n } from "#src/i18n/i18n";
import { wordsOf } from "#src/lib/data/type-words";
import { listOf } from "#src/lib/format";
import { escapeRegExp } from "#src/lib/reg-exp";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

// The form of a table (gardening test of 2026-12-14, J3): its columns, each renamed, made optional
// or required, or taken off, and one added with the row of « Nouvelle table », written in its file.
// A rename goes through TypeScript, which renames the code that reads the column too; the migration
// is written at the commit, as for any change of the tables. Each column's constraints, as chips,
// and the popover that writes them (J23, column-constraints.tsx); the checks of the code under
// the columns, read only.

/** What the form writes; read only without. */
export interface TableFormEdits {
  edit: (edit: TableEdit) => Promise<string | undefined>;
  /** Renames a column, and the code that reads it: why not, or nothing. */
  rename: (column: TableColumn, name: string) => Promise<string | undefined>;
}

const typeWord = (type: string) => {
  // Not in the list: « Nouvelle table » does not write them.
  if (type === "time") return i18n.t("fields:table.time");
  if (type === "json" || type === "jsonb") return "JSON";
  const name = TYPE_NAMES[type];
  return name === undefined ? type : wordsOf(name);
};

/** The type of a column in words: a relation by the table it points at, a list as such. */
function typeOf(column: TableColumn, tables: readonly TableReference[]) {
  if (column.references) {
    const variable = column.references.table;
    const target = tables.find((table) => table.declaredAs === variable);
    return i18n.t("fields:table.relation", { table: target?.name ?? variable });
  }
  const words = column.values ? wordsOf("enum") : typeWord(column.type);
  return column.array ? i18n.t("fields:table.arrayOf", { type: words }) : words;
}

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

/**
 * What a column's row is known by, as the text changes: its name, not its place, which every change
 * above it moves (an import added by the first constraint). With its rank for a name written twice,
 * in code being typed.
 */
function keyOf(columns: readonly TableColumn[], index: number) {
  const { name } = columns[index]!;
  return columns.findIndex((column) => column.name === name) === index ? name : `${name}:${index}`;
}

/**
 * Where the name of a column is in the text, its definition starting at `definition`: `nom: text()`,
 * `"nom": text()`. None when something else stands between them, a comment say.
 */
export function keyOffset(text: string, name: string, definition: number) {
  const match = new RegExp(`(["']?)${escapeRegExp(name)}\\1\\s*:\\s*$`).exec(
    text.slice(0, definition),
  );
  return match ? match.index + (match[1]?.length ?? 0) : undefined;
}

/** Under this width, the card holds neither the column of the constraints nor a row of buttons. */
const NARROW_PX = 720;

/** Whether the element given the ref is narrower than {@link NARROW_PX}. */
function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  const ref = useCallback((element: HTMLElement | null) => {
    if (!element) return undefined;
    const observer = new ResizeObserver(() => {
      const width = element.offsetWidth;
      // None while the pane is hidden: what it showed stays.
      if (width > 0) setNarrow(width < NARROW_PX);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [narrow, ref] as const;
}

export function TableForm({
  table,
  place,
  tables,
  type,
  edits,
  locked = false,
  oldVersionColumns = [],
}: {
  table: IndexedTable;
  /** Its place among the tables of its file, from 0: where a column is added. */
  place: number;
  /** The tables a relation can point at. */
  tables: readonly TableReference[];
  /** What the table is for: the part of the form under its documentation. */
  type?: ReactNode;
  edits?: TableFormEdits | undefined;
  /** Nothing is written now: the file is read only, or a merge is on its way. */
  locked?: boolean;
  /** The columns the old versions of the workflows use: none of them is removed (step 9). */
  oldVersionColumns?: readonly OldVersionColumn[] | undefined;
}) {
  const { t } = useTranslation(["fields", "common"]);
  const canWrite = useCanWrite();
  const titleId = useId();
  const rulesId = useId();
  const [narrow, sizeRef] = useNarrow();
  const [error, setError] = useState<string>();
  // Writes under way: a name typed or a column added is queued (G18), so the field of a name and
  // the button that adds a column stay live while another write is sent. Disabled, a click on
  // « Add a column » that left a name field (and so started its rename) fell on a button that had just
  // gone inactive and was lost, as the keys typed into the row it added.
  const [sending, setSending] = useState(0);
  const unwritable = !edits || locked;
  const disabled = unwritable || sending > 0;

  /** Writes a change, its refusal said under the columns. */
  const write = async (made: () => Promise<string | undefined>) => {
    setSending((count) => count + 1);
    setError(undefined);
    try {
      const refused = await made();
      setError(refused);
      return refused;
    } finally {
      setSending((count) => count - 1);
    }
  };

  // « Ajouter une colonne » writes a column at once, an optional text under a name no column has:
  // it is renamed, retyped and constrained in its row, as any other (#533).
  // The names given to columns still on their way (G18): a click lands before the render that shows
  // the column of the one before, so the columns alone gave both the same name and the second
  // was refused. A name leaves the set once the table shows it, or when its addition is refused.
  const handedOut = useRef(new Set<string>());
  useEffect(() => {
    for (const name of handedOut.current) {
      if (table.columns.some((column) => column.name === name)) handedOut.current.delete(name);
    }
  });
  const addAtOnce = () => {
    const base = t("column.baseName");
    const taken = new Set([...table.columns.map((column) => column.name), ...handedOut.current]);
    let number = 1;
    while (taken.has(`${base}_${number}`)) number += 1;
    const name = `${base}_${number}`;
    handedOut.current.add(name);
    void write(() =>
      edits!.edit({
        kind: "column-add",
        table: place,
        column: { name, type: "string", optional: true },
      }),
    ).then((refused) => {
      if (refused !== undefined) handedOut.current.delete(name);
    });
  };

  const head = `py-2 font-medium whitespace-nowrap ${narrow ? "px-2" : "px-3"}`;
  return (
    <section
      ref={sizeRef}
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={titleId} className="font-mono text-sm font-semibold">
          {table.label ?? table.name ?? table.declaredAs ?? "table"}
        </h2>
        {table.declaredAs && (
          <p className="text-xs text-muted-foreground">
            <Trans
              t={t}
              i18nKey="table.readBy"
              values={{ name: table.declaredAs }}
              components={{ code: <code className="font-mono" /> }}
            />
          </p>
        )}
      </div>
      {((edits && canWrite) || table.label !== undefined || table.doc !== undefined) && (
        <TableDocumentation
          subject={table.name ?? table.declaredAs ?? "table"}
          label={table.label}
          doc={table.doc}
          disabled={disabled}
          onSave={(next) =>
            write(() => edits!.edit({ kind: "documentation", table: place, ...next }))
          }
        />
      )}
      {type}
      <div className="overflow-x-auto rounded-lg border">
        <table
          aria-label={
            table.name === undefined
              ? t("table.columns")
              : t("table.columnsOf", { name: table.name })
          }
          className="w-full text-sm"
        >
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              {/* The names read whole; the options, as tags, take the room left. */}
              <th
                scope="col"
                // Over the card, as its row is: the cells pass under it.
                className={`${head} sticky left-0 z-1 bg-card bg-linear-to-r from-muted/50 to-muted/50 ${narrow ? "w-32" : "w-40"}`}
              >
                {t("heads.column")}
              </th>
              <th scope="col" className={head}>
                {t("heads.type")}
              </th>
              <th scope="col" className={head}>
                {t("heads.options")}
              </th>
              <th scope="col" className={head}>
                {t("heads.default")}
              </th>
              <th scope="col" className="px-1">
                <span className="sr-only">{t("heads.remove")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {table.columns.map((column, index) => (
              <ColumnLine
                key={keyOf(table.columns, index)}
                narrow={narrow}
                column={column}
                type={typeOf(column, tables)}
                disabled={disabled}
                nameLocked={unwritable}
                onRename={(name) => write(() => edits!.rename(column, name))}
                onToggle={(option, on) =>
                  void write(() =>
                    edits!.edit(
                      option === "optional"
                        ? { kind: "column-optional", at: column.at.from, optional: on }
                        : option === "unique"
                          ? { kind: "column-unique", table: place, column: column.name, unique: on }
                          : option === "ignoreCase"
                            ? {
                                kind: "column-unique",
                                table: place,
                                column: column.name,
                                unique: true,
                                ignoreCase: on,
                              }
                            : {
                                kind: "column-private",
                                table: place,
                                column: column.name,
                                private: on,
                              },
                    ),
                  )
                }
                onRemove={() =>
                  write(async () => {
                    const using = oldVersionColumns.filter(
                      (use) => use.table === table.name && use.column === column.name,
                    );
                    if (using.length > 0) {
                      // Its runs left on that version would fail at the step that names it.
                      return t("table.usedByVersions", {
                        count: using.length,
                        versions: listOf(
                          using.map(({ slug, version }) => t("table.versionOf", { version, slug })),
                        ),
                        column: column.name,
                      });
                    }
                    return edits!.edit({ kind: "column-remove", at: column.at.from });
                  })
                }
                onType={(choice) =>
                  write(() =>
                    edits!.edit({
                      kind: "column-type",
                      table: place,
                      column: column.name,
                      ...choice,
                    }),
                  )
                }
                tables={tables}
                onDocument={(next) =>
                  write(() =>
                    edits!.edit({
                      kind: "documentation",
                      table: place,
                      column: column.name,
                      ...next,
                    }),
                  )
                }
                onDefault={(value) =>
                  edits!.edit({
                    kind: "column-default",
                    table: place,
                    column: column.name,
                    ...(value === undefined ? {} : { default: value }),
                  })
                }
                // Read by what the form cannot write now: its button stays, its field does not.
                defaultDisabled={!edits || locked}
                constraints={
                  canWrite &&
                  columnConstrainable(column) && (
                    // Its fields say their own refusal, as a drawer's settings do.
                    <ColumnConstraintsButton
                      column={column}
                      disabled={!edits || locked}
                      onConstrain={(constraints, from) =>
                        edits!.edit({
                          kind: "column-constraints",
                          table: place,
                          column: column.name,
                          constraints,
                          from,
                        })
                      }
                    />
                  )
                }
              />
            ))}
          </tbody>
        </table>
      </div>
      <WritersOnly>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={unwritable}
          onClick={addAtOnce}
        >
          <Plus aria-hidden /> {t("column.add")}
        </Button>
      </WritersOnly>
      {table.checks && table.checks.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h3 id={rulesId} className="text-xs font-medium text-muted-foreground">
            {t("table.rules")}
          </h3>
          <ul aria-labelledby={rulesId} className="flex flex-col gap-1">
            {table.checks.map((check) => (
              <li
                key={check.at.from}
                className="flex items-start justify-between gap-2 rounded-md border bg-muted/40 px-2 py-1 font-mono text-[11px] break-all"
              >
                <span>{check.code}</span>
                {edits && canWrite && (
                  <RemoveButton
                    type="button"
                    label={t("rowCheck.remove", { name: check.name ?? check.code })}
                    disabled={disabled}
                    onClick={() =>
                      void write(() =>
                        edits.edit({ kind: "check-remove", table: place, at: check.at.from }),
                      )
                    }
                  />
                )}
              </li>
            ))}
          </ul>
          <WritersOnly>
            <p className="text-xs text-muted-foreground">{t("table.rulesHint")}</p>
          </WritersOnly>
        </div>
      )}
      <WritersOnly>
        <TableRowChecks
          columns={table.columns}
          disabled={disabled}
          onAdd={(check) => write(() => edits!.edit({ kind: "check-add", table: place, ...check }))}
        />
      </WritersOnly>
      <TableIndexes
        indexes={table.indexes ?? []}
        columns={table.columns}
        disabled={disabled}
        onAdd={(index) => write(() => edits!.edit({ kind: "index-add", table: place, index }))}
        onRemove={(index) =>
          write(() => edits!.edit({ kind: "index-remove", table: place, at: index.at.from }))
        }
      />
      <FormError message={error} />
    </section>
  );
}

/** A column of the table: its name written when the field is left or on Entrée, Échap undoing it. */
function ColumnLine({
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
      <tr className="border-t">
        {/* In sight while the rest scrolls: whose constraints these are. */}
        <th scope="row" className="sticky left-0 z-1 bg-card px-2 py-1 text-left font-normal">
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
        </th>
        <td className={cn("py-1 whitespace-nowrap", pad)}>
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
        </td>
        <td className={cn("py-1", pad, !narrow && "min-w-40")}>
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
        </td>
        <td className={cn("py-1 text-xs text-muted-foreground", pad, !narrow && "min-w-24")}>
          <ColumnDefaultCell
            column={column}
            said={fill?.said}
            mono={fill?.code === true}
            disabled={defaultDisabled}
            onDefault={onDefault}
          />
        </td>
        <td className="px-1 py-1">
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
        </td>
      </tr>
      {documenting && (
        <tr>
          <td colSpan={5} className="px-3 pb-2">
            <TableDocumentation
              subject={column.name}
              label={column.label}
              doc={column.doc}
              disabled={disabled}
              onSave={onDocument}
            />
          </td>
        </tr>
      )}
    </>
  );
}
