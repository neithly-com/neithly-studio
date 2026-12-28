import { sayIn } from "@repo/schemas";
import { Check, Pencil, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  generated,
  useExtensionDocument,
  type Where,
} from "#src/components/extension-screens/document-field";
import { useProjectNames } from "#src/components/extension-screens/project-names";
import type { TableComponent } from "#src/components/extension-screens/table-data";
import { IconButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { Select } from "#src/components/ui/select";
import { WritersOnly } from "#src/components/writers-only";
import { readAt, writeAt } from "#src/lib/extension-screens";
import { useCanWrite } from "#src/lib/rights";
import { cn } from "#src/lib/utils";

/** What a table says of its rows when they are rows of a document it may change. */
type RowsRule = Extract<TableComponent["rows"], { document: string }>;
type Field = NonNullable<RowsRule["fields"]>[number];
type TableRow = { key: string; title: string; index?: number | undefined; value?: unknown };

/** The row being made, before it is saved: it is not in the document until its check is pressed. */
const NEW = "\u0000new";

/**
 * The leading fields of the rows of a table (a name, a table, a description), and what changes the
 * rows: a pencil that turns a row's fields into inputs, a trash, and an add that opens an empty row
 * on top. An edit is held here and written as one change by the check (or dropped by the cross), the
 * name of a permission being its identity for the code that asks for it.
 */
export function useRowFields(component: TableComponent, where: Where, rows: readonly TableRow[]) {
  const rule = "document" in component.rows ? component.rows : undefined;
  const canWrite = useCanWrite();
  const { i18n } = useTranslation("screens");
  const fresh = (value: unknown) => generated(value, i18n.language, where.messages);
  const { document, save } = useExtensionDocument(where, rule?.document ?? "");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const list = rule && document.data ? readAt(document.data.value, rule.path) : undefined;
  const items: unknown[] = Array.isArray(list) ? list : [];
  // Another extension's document is only read: nothing here writes it.
  const own = rule !== undefined && rule.extension === undefined && document.data !== undefined;
  const paths = rule ? [rule.title, ...(rule.fields ?? []).map((field) => field.path)] : [];

  const open = (key: string, from: unknown) => {
    setDraft(
      Object.fromEntries(
        paths.map((path) => {
          const value = readAt(from, path);
          return [path, typeof value === "string" ? value : ""];
        }),
      ),
    );
    setEditing(key);
  };
  const made = (from: unknown) =>
    Object.entries(draft).reduce((row, [path, value]) => writeAt(row, path, value), from);
  const named = draft[rule?.title ?? ""]?.trim() ?? "";
  // A name is what the code asks for: empty, or the same as another row's, is not saved.
  const valid = named !== "" && !rows.some((row) => row.title === named && row.key !== editing);
  const commit = async () => {
    if (!rule || !valid) return;
    if (editing === NEW) {
      await save(rule.path, [...items, made(fresh(rule.add?.default))]);
    } else {
      const at = rows.find((row) => row.key === editing)?.index;
      if (at === undefined) return;
      await save(
        rule.path,
        items.map((item, index) => (index === at ? made(item) : item)),
      );
    }
    setEditing(null);
  };
  return {
    rule,
    enabled: own && canWrite,
    editing,
    draft,
    valid,
    setDraft,
    startEdit: (row: TableRow) => open(row.key, row.value),
    startAdd: () => open(NEW, fresh(rule?.add?.default)),
    cancel: () => setEditing(null),
    commit,
    remove: (row: TableRow) =>
      rule &&
      save(
        rule.path,
        items.filter((_, index) => index !== row.index),
      ),
  };
}

export type RowFields = ReturnType<typeof useRowFields>;

/** One cell: the text of the field at rest, an input (a list of tables for a `select`) in a row being edited. */
export function FieldCell({
  field,
  path,
  value,
  edit,
  where,
  mono = false,
  title,
}: {
  /** The accessible name of the input of a row title, which no field names. */
  title?: string;
  field: Pick<Field, "label" | "control" | "from" | "options"> | undefined;
  path: string;
  value: unknown;
  edit: RowFields | undefined;
  where: Where;
  mono?: boolean;
}) {
  const { i18n } = useTranslation("screens");
  const names = useProjectNames(where, field?.from, undefined, {});
  const label = field ? sayIn(i18n.language, field.label, where.messages) : (title ?? "");
  const text = typeof value === "string" ? value : "";
  // A name taken from the project (a table) is code, as the name of the row is.
  if (!edit)
    return (
      <span className={mono || field?.from !== undefined ? "font-mono" : undefined}>{text}</span>
    );
  const draft = edit.draft[path] ?? "";
  const set = (next: string) => edit.setDraft({ ...edit.draft, [path]: next });
  return field?.control === "select" ? (
    <Select
      aria-label={label}
      // The names of the project (a table) are code in the list too, as they are at rest. A list of fixed choices is words.
      className={cn(
        "w-full min-w-32",
        field.from !== undefined && "font-mono [&>option]:font-mono",
      )}
      value={draft}
      onChange={(event) => set(event.target.value)}
    >
      <option value="" />
      {(field.options ?? []).map((option) => (
        <option key={option.value} value={option.value}>
          {sayIn(i18n.language, option.label, where.messages)}
        </option>
      ))}
      {[...new Set([...names, ...(draft ? [draft] : [])])]
        .filter((name) => !(field.options ?? []).some((option) => option.value === name))
        .map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
    </Select>
  ) : (
    <Input
      aria-label={label}
      className={mono ? "w-full min-w-32 font-mono" : "w-full min-w-32"}
      value={draft}
      onChange={(event) => set(event.target.value)}
    />
  );
}

/** The buttons at the end of a row: the pencil and the trash, or the check and the cross. */
export function RowActions({ edit, row }: { edit: RowFields; row: TableRow | undefined }) {
  const { t } = useTranslation("screens");
  const rule = edit.rule;
  const key = row?.key ?? NEW;
  if (edit.editing === key) {
    return (
      <div className="flex items-center gap-1">
        <IconButton label={t("row.save")} disabled={!edit.valid} onClick={() => void edit.commit()}>
          <Check aria-hidden />
        </IconButton>
        <IconButton label={t("row.cancel")} onClick={edit.cancel}>
          <X aria-hidden />
        </IconButton>
      </div>
    );
  }
  if (!row || !rule) return null;
  return (
    <WritersOnly>
      <div className="flex items-center gap-1">
        {rule.editable && (
          <IconButton
            label={t("row.edit", { name: row.title })}
            disabled={!edit.enabled || edit.editing !== null}
            onClick={() => edit.startEdit(row)}
          >
            <Pencil aria-hidden />
          </IconButton>
        )}
        {rule.removable && (
          <IconButton
            label={t("row.remove", { name: row.title })}
            className="text-status-failed"
            disabled={!edit.enabled || edit.editing !== null}
            onClick={() => void edit.remove(row)}
          >
            <Trash2 aria-hidden />
          </IconButton>
        )}
      </div>
    </WritersOnly>
  );
}

/** The row being made, on top of the table: its inputs, nothing for the columns, a check and a cross. */
export function NewRow({
  edit,
  where,
  title,
  span,
  usedBy,
}: {
  edit: RowFields;
  where: Where;
  title: string;
  span: number;
  usedBy: boolean;
}) {
  const rule = edit.rule;
  if (!rule) return null;
  return (
    <tr className="border-b bg-muted/20">
      <th scope="row" className="px-3 py-2 text-left font-normal">
        <FieldCell
          title={title}
          path={rule.title}
          value={undefined}
          field={undefined}
          edit={edit}
          where={where}
          mono
        />
      </th>
      {(rule.fields ?? []).map((field) => (
        <td key={field.path} className="px-3 py-2">
          <FieldCell field={field} path={field.path} value={undefined} edit={edit} where={where} />
        </td>
      ))}
      <td colSpan={span} />
      {/* Nothing to say of a row that is not saved yet: it is not in the code, and the cell stays empty (mockup 1b). */}
      {usedBy && <td className="border-l px-3 py-2" />}
      <td className="px-3 py-2">
        <RowActions edit={edit} row={undefined} />
      </td>
    </tr>
  );
}

export { NEW as NEW_ROW };
