import { type FieldEdit, type SchemaField, type SchemaShape } from "@repo/element-index";
import { Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { type AddRule, CodeRules, type EditRule } from "#src/components/code-rules";
import type { Constrain } from "#src/components/field-constraints";
import { documented } from "#src/components/field-documentation";
import { EditRow } from "#src/components/field-edit-row";
import { head, ReadRow } from "#src/components/field-table-rows";
import { HeadCell } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Button } from "#src/components/ui/button";
import { FieldError } from "#src/components/ui/field";
import { cn } from "#src/lib/utils";

// The fields of a schema as a table (G3 of the big test: one system wherever there are fields):
// each field's type, whether it is a list (« Tableau ») or may be left out, and its constraints as
// chips, as element-index reads them from its zod. Where the file is written, each field is
// renamed, typed, made a list or optional, and taken off in its row, and the button after its
// chips opens the popover « Contraintes · <champ> », which writes them (field-constraints.tsx);
// the last one, « Documentation · <champ> », its `.describe` (field-documentation.tsx). Under
// the table, the rules in code on all the fields, « Contraintes sur l'ensemble » (code-rules.tsx).
// « Ajouter un champ » adds one, and the « + » beside the type of an object adds one to it, under
// its path. Each change is written in its zod by element-index's writer.

/** Writes an edit of a field in its file: why it could not, or nothing. */
export type EditField = (edit: FieldEdit) => Promise<string | undefined>;

/** Adds a field of that name to the schema: why it could not, or nothing. */
export type AddField = (name: string) => Promise<string | undefined>;

/** The path the fields of an object have, as the reader writes it: `address`, `items[]`. */
const pathIn = (field: SchemaField) =>
  `${field.parent === undefined ? "" : `${field.parent}.`}${field.name}${field.array ? "[]" : ""}`;

/**
 * The name a new field takes: `field`, numbered from 2 when the schema, or the object it goes in
 * (`parent`), has it (P7).
 */
function freeName(shape: SchemaShape, parent?: string, handedOut?: ReadonlySet<string>) {
  const taken = new Set(
    shape.fields.filter((field) => field.parent === parent).map((field) => field.name),
  );
  for (const name of handedOut ?? []) taken.add(name);
  for (let number = 1; ; number++) {
    const name = number === 1 ? "field" : `field${number}`;
    if (!taken.has(name)) return name;
  }
}

/**
 * The fields of a schema (G3): Champ, Type, Tableau, Facultatif, Contraintes, then the button of
 * each one's documentation. The rules on all of them follow, as « Contraintes sur l'ensemble ».
 * With `onEdit`, each row changes its field and its documentation, and with `onAdd`, « Ajouter un
 * champ » adds one; with `onConstrain`, the constraints of a field change in its popover. With
 * `onRule`, the rules in code change, a field's in its popover, and with `onAddRule`, one is added
 * on all the fields. Read only without them: the documentation of those that have one, in a column
 * there only then.
 */
export function FieldTable({
  shape,
  label,
  onConstrain,
  onEdit,
  onAdd,
  onRule,
  onAddRule,
  disabled = false,
}: {
  shape: SchemaShape;
  label: string;
  onConstrain?: Constrain | undefined;
  onEdit?: EditField | undefined;
  onAdd?: AddField | undefined;
  onRule?: EditRule | undefined;
  onAddRule?: AddRule | undefined;
  /** Nothing is written now: the file is read only, or a merge is on its way. */
  disabled?: boolean;
}) {
  const { t } = useTranslation("fields");
  // The field just added, by the object it is in and its name, until its name field has the focus.
  const [added, setAdded] = useState<{ parent?: string | undefined; name: string }>();
  const focused = useCallback(() => setAdded(undefined), []);
  // A field added to an object of the schema, named as a new one is, under its path.
  const addIn = async (edit: EditField, object: SchemaField) => {
    const parent = pathIn(object);
    const name = freeName(shape, parent);
    const why = await edit({ kind: "field-add-in", at: object.at.from, code: object.code, name });
    if (why === undefined) setAdded({ parent, name });
    return why;
  };
  const documentation = onEdit !== undefined || shape.fields.some(documented);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string>();
  // The names given to additions still on their way (G18): a click lands before the render that
  // shows the field of the one before, so the shape alone gave both the same name, and the second
  // was refused. A name leaves the set once the shape shows it, or when its addition is refused.
  const handedOut = useRef(new Set<string>());
  useEffect(() => {
    for (const name of handedOut.current) {
      if (shape.fields.some((field) => field.parent === undefined && field.name === name)) {
        handedOut.current.delete(name);
      }
    }
  });
  const add = async () => {
    if (!onAdd) return;
    const name = freeName(shape, undefined, handedOut.current);
    handedOut.current.add(name);
    setAdding(true);
    const why = await onAdd(name);
    if (why !== undefined) handedOut.current.delete(name);
    setAdding(false);
    setAddError(why);
    if (why === undefined) setAdded({ name });
  };
  return (
    <>
      {shape.fields.length > 0 && (
        <TableFrame
          label={label}
          regionLabel={t("table.scrollable", { table: label })}
          room="content"
          firstWidth="11rem"
        >
          <thead>
            <tr>
              <HeadCell frozen className={head}>
                {t("heads.field")}
              </HeadCell>
              <HeadCell className={head}>{t("heads.type")}</HeadCell>
              <HeadCell className={head}>{t("heads.array")}</HeadCell>
              <HeadCell className={head}>{t("heads.optional")}</HeadCell>
              {/* The rest of the width: its chips wrap there, the other columns as wide as they read. */}
              <HeadCell className={cn(head, "w-full")}>{t("heads.constraints")}</HeadCell>
              {documentation && (
                <HeadCell className="px-1">
                  <span className="sr-only">{t("heads.documentation")}</span>
                </HeadCell>
              )}
              {onEdit && (
                <HeadCell className="px-1">
                  <span className="sr-only">{t("heads.remove")}</span>
                </HeadCell>
              )}
            </tr>
          </thead>
          <tbody>
            {shape.fields.map((field, index) =>
              onEdit ? (
                <EditRow
                  // A row stays the row of its place while its field is renamed: the focus stays
                  // in its name field. Another field there, its row is put back to it.
                  // oxlint-disable-next-line react/no-array-index-key -- see above
                  key={index}
                  field={field}
                  number={index + 1}
                  disabled={disabled}
                  focus={
                    added !== undefined &&
                    field.parent === added.parent &&
                    field.name === added.name
                  }
                  onFocused={focused}
                  onEdit={onEdit}
                  onAddIn={field.type === "object" ? () => addIn(onEdit, field) : undefined}
                  onConstrain={onConstrain}
                  onRule={onRule}
                />
              ) : (
                <ReadRow
                  key={`${field.parent ?? ""}.${field.name}`}
                  field={field}
                  disabled={disabled}
                  onConstrain={onConstrain}
                  onRule={onRule}
                  documentation={documentation}
                />
              ),
            )}
          </tbody>
        </TableFrame>
      )}
      {shape.fields.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("field.none")}</p>
      )}
      {onAdd && (
        <div className="flex flex-col gap-1">
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            disabled={disabled || adding}
            onClick={() => void add()}
          >
            <Plus aria-hidden /> {t("field.add")}
          </Button>
          <FieldError className="text-xs">{addError}</FieldError>
        </div>
      )}
      <CodeRules
        label={
          shape.rules ? t("rules.onAllCounted", { count: shape.rules.length }) : t("rules.onAll")
        }
        addLabel={t("rules.addOnAll")}
        newLabel={t("rules.newOnAll")}
        members={shape.fields
          .filter((field) => field.parent === undefined)
          .map((field) => field.name)}
        placeholder="value.end >= value.start"
        rules={shape.rules}
        disabled={disabled}
        onRule={onRule}
        onAdd={onAddRule}
      />
    </>
  );
}
