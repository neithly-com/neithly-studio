import {
  type DefaultKind,
  NEW_COLUMN_TYPES,
  NEW_DEFAULTS,
  type NewColumn,
  type NewColumnType,
  NOW,
  type OnDelete,
  type TableReference,
} from "@repo/element-index";
import type { ParseKeys } from "i18next";
import { Plus, X } from "lucide-react";
import {
  type Dispatch,
  type KeyboardEvent,
  type ReactNode,
  type SetStateAction,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation, Trans } from "react-i18next";

import { type ColumnOption, ColumnOptions } from "#src/components/column-options";
import { Button } from "#src/components/ui/button";
import { Combobox } from "#src/components/ui/combobox";
import { IconButton, RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { Select } from "#src/components/ui/select";
import { TypeIcon } from "#src/components/ui/type-badge";
import { i18n } from "#src/i18n/i18n";
import { wordsOf as wordsByKey } from "#src/i18n/words";
import { wordsOf } from "#src/lib/data/type-words";
import { cn } from "#src/lib/utils";

// The columns of a new table (V3-nouvel-element): a name and a type each, whether a row may leave
// it empty, and what its type needs besides: the values of a list of choices, the table a relation
// points at, a default where a value is picked (gardening test of 2026-12-14, J1, J2 and J4).

/** Said under a type whose name does not tell enough: what its values are. */
const TYPE_NOTES: Partial<Record<NewColumnType, string>> = wordsByKey(
  ["decimal", "number", "date"],
  (type) => i18n.t(`fields:typeNotes.${type}`),
);

export interface ColumnRow {
  /** Kept as rows come and go: React keys them by it. */
  id: number;
  name: string;
  type: NewColumnType;
  optional: boolean;
  /**
   * Its default: none, `true` or `false` for a boolean, a value for a list of choices, `now` for a
   * day or a moment, else as typed.
   */
  default: string;
  /** The values of a list of choices. */
  values: string[];
  /** The name of the table a relation points at, none while it is not chosen. */
  references: string;
  /** A list of values of its type (#530). */
  array: boolean;
  /** No two rows hold the same value. */
  unique: boolean;
  /** With `unique`, on a text: `Ann` and `ann` are the same value. */
  ignoreCase: boolean;
  /** What deleting the row a relation points at does; none: it is refused. */
  onDelete: OnDelete | "";
}

/** A row with nothing typed yet: a required text. */
export const emptyColumnRow = (id: number): ColumnRow => ({
  id,
  name: "",
  type: "string",
  optional: false,
  default: "",
  values: [],
  references: "",
  array: false,
  unique: false,
  ignoreCase: false,
  onDelete: "",
});

/** A column as `createTable` writes it, from its row: what its type does not take left out. */
export function columnOfRow(row: ColumnRow, tables: readonly TableReference[]): NewColumn {
  const column: NewColumn = { name: row.name.trim(), type: row.type };
  if (row.optional) column.optional = true;
  if (row.type === "enum") column.values = row.values;
  if (row.array && row.type !== "relation") column.array = true;
  if (!column.array && NEW_DEFAULTS[row.type] !== undefined && row.default.trim() !== "") {
    column.default = row.type === "boolean" ? row.default === "true" : row.default.trim();
  }
  if (row.type === "relation") {
    const target = tables.find((table) => table.name === row.references);
    if (target) column.references = target;
    if (row.onDelete !== "") column.onDelete = row.onDelete;
  }
  if (row.unique) column.unique = true;
  if (row.unique && row.ignoreCase && row.type === "string" && !row.array) column.ignoreCase = true;
  return column;
}

/** A column of the list: its name, then its type in short; a button for one that is edited. */
export function ColumnItem({
  name,
  summary,
  current,
  onSelect,
}: {
  name: string;
  summary: string;
  current?: boolean;
  onSelect?: () => void;
}) {
  const content = (
    <>
      <span className="truncate font-mono text-[13px]">{name}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{summary}</span>
    </>
  );
  const row = "flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-left";
  return (
    <li>
      {onSelect ? (
        <button
          type="button"
          aria-current={current || undefined}
          onClick={onSelect}
          className={cn(
            row,
            "cursor-pointer outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring",
            current && "bg-muted hover:bg-muted",
          )}
        >
          {content}
        </button>
      ) : (
        <div className={row}>{content}</div>
      )}
    </li>
  );
}

/** What a column is, in a few words: `→ clients`, `text · unique`, `decimal?`. */
function summaryOf(row: ColumnRow) {
  const words =
    row.type === "relation"
      ? row.references
        ? i18n.t("fields:table.relation", { table: row.references })
        : wordsOf("relation")
      : row.array
        ? i18n.t("fields:table.arrayOf", { type: wordsOf(row.type) })
        : wordsOf(row.type);
  const typed = row.optional ? `${words}?` : words;
  return row.unique ? `${typed} · ${i18n.t("fields:column.uniqueWord")}` : typed;
}

/**
 * The columns of a new table: their list on the left, between its key and its date, and the one
 * chosen edited on the right.
 */
export function ColumnRows({
  rows,
  tables,
  onRowsChange,
  before,
  after,
  onAdd,
}: {
  rows: ColumnRow[];
  /** The tables a relation can point at. */
  tables: readonly TableReference[];
  onRowsChange: Dispatch<SetStateAction<ColumnRow[]>>;
  /** A row was added, its name still to type. */
  onAdd?: () => void;
  /** Items that are not typed, before and after those that are: a table's key and its date. */
  before?: ReactNode;
  after?: ReactNode;
}) {
  const { t } = useTranslation("fields");
  const titleId = useId();
  const nextRow = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<number>();
  // The focus is to go to the name of the chosen column, or to the button that adds one.
  const toFocus = useRef(false);
  const shown = rows.find((row) => row.id === chosen) ?? rows[0];
  const place = shown ? rows.indexOf(shown) + 1 : 0;

  const change = (id: number, change: Partial<ColumnRow>) =>
    onRowsChange((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)));

  useEffect(() => {
    if (!toFocus.current) return;
    toFocus.current = false;
    const name = box.current?.querySelector<HTMLInputElement>("[data-column-name]");
    if (name) name.focus();
    else box.current?.querySelector<HTMLButtonElement>("[data-add]")?.focus();
  }, [rows]);

  // The list scrolls: the column shown stays in sight, the one just added included.
  useEffect(() => {
    box.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [rows.length, chosen]);

  const addRow = () => {
    // The rows outlive this component (the dialog keeps them when it is closed), so its own count
    // restarts at 0 on reopening: the id comes after those that exist, or two rows share one and
    // renaming one renames both.
    const id = Math.max(nextRow.current, ...rows.map((row) => row.id)) + 1;
    nextRow.current = id;
    toFocus.current = true;
    setChosen(id);
    onRowsChange((current) => [...current, emptyColumnRow(id)]);
    onAdd?.();
  };

  const removeRow = (row: ColumnRow) => {
    const at = rows.indexOf(row);
    toFocus.current = true;
    setChosen((rows[at + 1] ?? rows[at - 1])?.id);
    onRowsChange((current) => current.filter((each) => each.id !== row.id));
  };

  return (
    <div ref={box} role="group" aria-labelledby={titleId} className="flex flex-col gap-2">
      <span id={titleId} className="text-sm font-medium">
        {t("column.title")}
      </span>
      {/* A height of its own, the columns scrolling in it: the buttons under it stay in place. */}
      <div className="grid min-h-80 shrink-0 grid-cols-1 rounded-lg border sm:h-96 sm:grid-cols-[14rem_minmax(0,1fr)] sm:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 min-w-0 flex-col gap-1 border-b p-2 sm:border-r sm:border-b-0">
          {/* Room for the focus ring of its buttons, which the scroll would cut. */}
          <ul className="-m-0.5 flex min-h-0 flex-col gap-0.5 overflow-y-auto p-0.5">
            {before}
            {rows.map((row, at) => (
              <ColumnItem
                key={row.id}
                name={row.name.trim() || t("column.unnamed", { position: at + 1 })}
                summary={summaryOf(row)}
                current={row === shown}
                onSelect={() => setChosen(row.id)}
              />
            ))}
            {after}
          </ul>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-add
            className="self-start"
            onClick={addRow}
          >
            <Plus aria-hidden /> {t("column.add")}
          </Button>
        </div>
        {shown && (
          <ColumnRowFields
            key={shown.id}
            row={shown}
            // Said by its name, or its place while it has none.
            said={shown.name.trim() || String(place)}
            place={place}
            tables={tables}
            onChange={(changed) => change(shown.id, changed)}
            onRemove={() => removeRow(shown)}
          />
        )}
      </div>
    </div>
  );
}

/** A label above its field, the column it is about said to a screen reader. */
function Above({ id, words, name }: { id: string; words: ParseKeys<"fields">; name: string }) {
  const { t } = useTranslation("fields");
  return (
    <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
      <Trans
        t={t}
        i18nKey={words}
        values={{ name }}
        components={{ hidden: <span className="sr-only" /> }}
      />
    </label>
  );
}

/** The column chosen in a new table: its name, its type, what its type needs, its options. */
function ColumnRowFields({
  row,
  said,
  place,
  tables,
  onChange,
  onRemove,
}: {
  row: ColumnRow;
  said: string;
  place: number;
  tables: readonly TableReference[];
  onChange: (change: Partial<ColumnRow>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  const note = TYPE_NOTES[row.type];
  const kind = NEW_DEFAULTS[row.type];
  const choices = kind && defaultChoicesOf(kind, row.values);
  const options: ColumnOption[] = [
    { key: "optional", label: t("options.optional"), on: row.optional },
    {
      key: "unique",
      label: t("options.unique"),
      on: row.unique,
      unavailable: row.array ? t("options.notWithList") : undefined,
    },
    ...(row.type === "string" && !row.array
      ? [
          {
            key: "ignoreCase" as const,
            label: t("options.ignoreCase"),
            on: row.unique && row.ignoreCase,
            unavailable: row.unique ? undefined : t("options.onlyWithUnique"),
          },
        ]
      : []),
    ...(row.type === "relation"
      ? []
      : [
          {
            key: "array" as const,
            label: t("options.array"),
            on: row.array,
            unavailable: row.unique ? t("options.notWithUnique") : undefined,
          },
        ]),
  ];
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto p-3">
      <div className="flex flex-col gap-1">
        <Above id={`${id}-name`} words="column.nameLabel" name={String(place)} />
        <div className="flex items-center gap-2">
          <Input
            id={`${id}-name`}
            data-column-name
            value={row.name}
            className="min-w-0 flex-1 font-mono"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("column.example")}
            onChange={(changed) => onChange({ name: changed.target.value })}
          />
          <RemoveButton
            type="button"
            label={t("column.remove", { name: said })}
            onClick={onRemove}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Above id={`${id}-type`} words="column.typeLabel" name={said} />
        <Select
          id={`${id}-type`}
          value={row.type}
          wrapperClassName="w-full"
          onChange={(changed) =>
            // A default is of its type: « 1 » typed for a number is no boolean.
            onChange({
              type: changed.target.value as NewColumnType,
              default: "",
              ...(changed.target.value === "relation" ? { array: false } : {}),
            })
          }
        >
          {NEW_COLUMN_TYPES.map((type) => (
            <option key={type} value={type}>
              <TypeIcon type={type} />
              {wordsOf(type)}
            </option>
          ))}
        </Select>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      {row.type === "relation" &&
        (tables.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("column.noTarget")}</p>
        ) : (
          <>
            <Target
              said={said}
              value={row.references}
              tables={tables}
              onChange={(value) => onChange({ references: value })}
            />
            <OnDeleteField
              said={said}
              value={row.onDelete}
              optional={row.optional}
              onChange={(onDelete) => onChange({ onDelete })}
            />
          </>
        ))}
      {row.type === "enum" && (
        <div className="text-xs text-muted-foreground">
          <ChoiceValues
            said={said}
            values={row.values}
            onChange={(values) =>
              onChange({
                values,
                // A default no longer among the values goes with it.
                ...(values.includes(row.default) ? {} : { default: "" }),
              })
            }
          />
        </div>
      )}
      {kind !== undefined && !row.array && (choices === undefined || choices.length > 0) && (
        <DefaultField
          said={said}
          value={row.default}
          choices={choices}
          onChange={(value) => onChange({ default: value })}
        />
      )}
      <div className="flex flex-col gap-1">
        <span aria-hidden className="text-xs font-medium text-muted-foreground">
          {t("options.label")}
        </span>
        <ColumnOptions
          field
          name={said}
          options={options}
          onToggle={(option, on) => {
            if (option === "optional") {
              // A column is required unless it is said optional (J2), and only an optional one
              // can be emptied.
              onChange({
                optional: on,
                ...(!on && row.onDelete === "set null" ? { onDelete: "" } : {}),
              });
            } else if (option === "unique")
              onChange({ unique: on, ...(on ? {} : { ignoreCase: false }) });
            else if (option === "ignoreCase") onChange({ ignoreCase: on });
            else if (option === "array") onChange({ array: on, ...(on ? { default: "" } : {}) });
          }}
        />
      </div>
    </div>
  );
}

/** What deleting the row a relation points at does to the rows that do. */
export function OnDeleteField({
  said,
  value,
  optional,
  disabled,
  onChange,
}: {
  said: string;
  value: OnDelete | "";
  /** Whether the column may be left empty: only then can it be emptied. */
  optional: boolean;
  disabled?: boolean;
  onChange: (value: OnDelete | "") => void;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Above id={id} words="column.onDelete" name={said} />
      <Select
        id={id}
        value={value}
        disabled={disabled}
        wrapperClassName="w-full"
        onChange={(changed) => onChange(changed.target.value as OnDelete | "")}
      >
        <option value="">{t("column.onDeletes.refuse")}</option>
        <option value="cascade">{t("column.onDeletes.cascade")}</option>
        {(optional || value === "set null") && (
          <option value="set null">{t("column.onDeletes.empty")}</option>
        )}
      </Select>
    </div>
  );
}

/** The defaults a kind is picked among, with their words; none for one that is typed. */
export function defaultChoicesOf(
  kind: DefaultKind,
  values: readonly string[],
): (readonly [string, string])[] | undefined {
  switch (kind) {
    case "boolean":
      return [
        ["true", i18n.t("fields:default.yes")],
        ["false", i18n.t("fields:default.no")],
      ];
    case "choice":
      return values.map((value) => [value, value]);
    case "day":
      return [[NOW, i18n.t("fields:default.writeDay")]];
    case "moment":
      return [[NOW, i18n.t("fields:default.writeMoment")]];
    default:
      return undefined;
  }
}

/** What a row takes when it gives no value: none, one of the choices, or what is typed. */
function DefaultField({
  said,
  value,
  choices,
  onChange,
}: {
  said: string;
  value: string;
  choices: readonly (readonly [string, string])[] | undefined;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Above id={id} words="default.for" name={said} />
      {choices ? (
        <Select
          id={id}
          value={value}
          wrapperClassName="w-full"
          onChange={(changed) => onChange(changed.target.value)}
        >
          <option value="">{t("default.none")}</option>
          {choices.map(([choice, words]) => (
            <option key={choice} value={choice}>
              {words}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          id={id}
          value={value}
          autoComplete="off"
          placeholder={t("default.none")}
          onChange={(changed) => onChange(changed.target.value)}
        />
      )}
    </div>
  );
}

/** The table a relation points at, by its key id. */
export function Target({
  said,
  value,
  tables,
  onChange,
}: {
  said: string;
  value: string;
  tables: readonly TableReference[];
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <Above id={id} words="column.toTable" name={said} />
      <Combobox
        id={id}
        value={value}
        mono
        wrapperClassName="w-full"
        options={[
          { value: "", label: t("column.chooseTable") },
          ...tables.map((table) => ({ value: table.name })),
        ]}
        onValueChange={onChange}
      />
    </div>
  );
}

/**
 * The values of a list of choices, typed one by one: Entrée, « + » or leaving the field adds the one
 * typed, each goes by its own button. A value it has already is said, not added twice.
 */
export function ChoiceValues({
  said,
  values,
  onChange,
}: {
  said: string;
  values: readonly string[];
  onChange: (values: string[]) => void;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  const [draft, setDraft] = useState("");
  const [twice, setTwice] = useState(false);
  const add = () => {
    const value = draft.trim();
    if (value === "") return;
    if (values.includes(value)) {
      setTwice(true);
      return;
    }
    onChange([...values, value]);
    setDraft("");
  };
  // In the form of the dialog: Entrée adds the value, it does not create the table.
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    add();
  };
  return (
    <div role="group" aria-label={t("values.of", { name: said })} className="flex flex-col gap-1.5">
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {values.map((value) => (
            <li
              key={value}
              className="inline-flex h-6 items-center gap-0.5 rounded-md border bg-muted pr-0.5 pl-1.5 text-[11px] text-foreground"
            >
              {value}
              <IconButton
                type="button"
                label={t("removeValue", { value })}
                className="size-5"
                onClick={() => onChange(values.filter((each) => each !== value))}
              >
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-1.5">
        <Input
          aria-label={t("values.addTo", { name: said })}
          placeholder={t("constraints.addValue")}
          value={draft}
          aria-describedby={twice ? `${id}-twice` : undefined}
          onChange={(changed) => {
            setDraft(changed.target.value);
            setTwice(false);
          }}
          onKeyDown={onKeyDown}
          // Leaving the field with a value typed adds it: clicking « Create » or closing the dialog
          // without Entrée used to drop it, and the code that used it no longer compiled (G37).
          onBlur={add}
          className="h-7 w-48 text-xs"
        />
        <IconButton
          type="button"
          label={t("values.addThisTo", { name: said })}
          variant="outline"
          size="icon-sm"
          disabled={draft.trim() === ""}
          onClick={add}
        >
          <Plus />
        </IconButton>
      </div>
      {twice && (
        <p id={`${id}-twice`} className="text-destructive">
          {t("values.twice")}
        </p>
      )}
    </div>
  );
}
