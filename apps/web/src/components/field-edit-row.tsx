import { fieldKindOf, type SchemaField } from "@repo/element-index";
import { Plus } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { EditRule } from "#src/components/code-rules";
import { typeWords } from "#src/components/field-chips";
import type { Constrain } from "#src/components/field-constraints";
import { DocumentationButton } from "#src/components/field-documentation";
import {
  FirstValueForm,
  KindOptions,
  kindChosen,
  NameField,
} from "#src/components/field-edit-parts";
import type { EditField } from "#src/components/field-table";
import { cell, ConstraintsCell, FlagCell, TypeWords } from "#src/components/field-table-rows";
import {
  useCommit,
  usePendingChoice,
  useSelectChoice,
} from "#src/components/organigram/part-settings";
import { Cell, RowHead } from "#src/components/table/cells";
import { FieldError } from "#src/components/ui/field";
import { IconButton, RemoveButton } from "#src/components/ui/icon-button";
import { Select } from "#src/components/ui/select";
import { cn } from "#src/lib/utils";

/**
 * A field its row changes: its name (written when left or on Entrée, Échap puts it back), its
 * type, its list and whether it may be left out (written when chosen), its constraints and its
 * documentation in their popovers, its removal. A list of values takes its first value before it is written. What its
 * zod refuses is said under the row.
 */
export function EditRow({
  field,
  number,
  disabled,
  focus,
  onFocused,
  onEdit,
  onAddIn,
  onConstrain,
  onRule,
}: {
  field: SchemaField;
  /** Its place in the table, from 1: what names its name field. */
  number: number;
  disabled: boolean;
  /** Just added: its name field takes the focus, its name chosen, to be typed over. */
  focus: boolean;
  onFocused: () => void;
  onEdit: EditField;
  /** For an object: adds a field to it, why it could not, or nothing. */
  onAddIn?: (() => Promise<string | undefined>) | undefined;
  onConstrain?: Constrain | undefined;
  onRule?: EditRule | undefined;
}) {
  const { t } = useTranslation("fields");
  const id = useId();
  const errorId = `${id}-error`;
  const path = field.parent === undefined ? "" : `${field.parent}.`;
  const name = `${path}${field.name}`;
  const where = { at: field.at.from, code: field.code };

  const [draft, setDraft] = useState(field.name);
  const naming = useCommit<string>({
    current: field.name,
    disabled,
    onCommit: (next) => onEdit({ kind: "field-name", ...where, name: next }),
    onSync: (reading, typedSince) =>
      setDraft((now) => (reading && typedSince(now.trim()) ? now : field.name)),
  });
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focus) return;
    nameInput.current?.focus();
    nameInput.current?.select();
    onFocused();
  }, [focus, onFocused]);

  const kind = fieldKindOf(field);
  // A list of values chosen: its first value is asked before anything is written.
  const [asking, setAsking] = useState(false);
  if (asking && kind === "enum") setAsking(false);
  const typing = usePendingChoice<string>(asking ? "enum" : (kind ?? ""), (next) => {
    const type = kindChosen(next);
    return type === undefined
      ? Promise.resolve(undefined)
      : onEdit({ kind: "field-type", ...where, type });
  });
  // Moved to with the keys of the closed list, not written yet.
  const [browsed, setBrowsed] = useState<string>();
  const select = useSelectChoice((next, written) => {
    if (!written) {
      setBrowsed(next);
      return;
    }
    setBrowsed(undefined);
    if (next === "enum" && kind !== "enum") {
      setAsking(true);
      return;
    }
    setAsking(false);
    if (next !== kind) typing.choose(next);
  });
  const [first, setFirst] = useState("");
  const [firstError, setFirstError] = useState<string>();
  const [creating, setCreating] = useState(false);
  const stopAsking = () => {
    setAsking(false);
    setFirst("");
    setFirstError(undefined);
  };
  const createList = async (event: FormEvent) => {
    event.preventDefault();
    const value = first.trim();
    if (value === "" || creating) return;
    setCreating(true);
    const why = await onEdit({ kind: "field-type", ...where, type: "enum", values: [value] });
    setCreating(false);
    setFirstError(why);
    if (why === undefined) setFirst("");
  };

  const listing = usePendingChoice(field.array === true, (array) =>
    onEdit({ kind: "field-array", ...where, array }),
  );
  const leaving = usePendingChoice(field.optional === true, (optional) =>
    onEdit({ kind: "field-optional", ...where, optional }),
  );

  const [addingIn, setAddingIn] = useState(false);
  const [addInError, setAddInError] = useState<string>();
  const addIn = async () => {
    if (!onAddIn) return;
    setAddingIn(true);
    const why = await onAddIn();
    setAddingIn(false);
    setAddInError(why);
  };

  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string>();
  const remove = async () => {
    setRemoving(true);
    const why = await onEdit({ kind: "field-remove", ...where });
    setRemoving(false);
    setRemoveError(why);
  };

  const error =
    naming.error ??
    typing.error ??
    firstError ??
    addInError ??
    listing.error ??
    leaving.error ??
    removeError;
  const described = (own: string | undefined) => (own ? errorId : undefined);
  // The reader does not tell a field in code a list, nor one that may be left out.
  const inCode = field.type === "code";
  return (
    <>
      <tr className={error ? "[&>*]:pb-0.5" : undefined}>
        <RowHead className={cell}>
          <NameField
            path={path}
            number={number}
            draft={draft}
            disabled={disabled}
            inputRef={nameInput}
            input={naming.fieldProps(id, false)}
            onChange={(next) => {
              setDraft(next);
              naming.setError(undefined);
            }}
            onCommit={() => naming.commit(draft.trim(), draft.trim())}
            onPutBack={draft !== field.name ? naming.putBack : undefined}
          />
        </RowHead>
        <Cell className={cn(cell, "whitespace-nowrap")}>
          {kind === undefined ? (
            <div className="flex min-h-7 items-center">
              <TypeWords field={field} type={typeWords(field)} />
            </div>
          ) : (
            <div className="flex w-36 flex-col gap-1">
              <div className="flex items-center gap-1">
                <Select
                  variant="inline"
                  aria-label={t("field.type", { name })}
                  value={browsed ?? typing.choice}
                  disabled={disabled}
                  aria-describedby={described(typing.error)}
                  wrapperClassName="min-w-0"
                  className="h-7 text-xs md:text-xs"
                  {...select}
                >
                  <KindOptions field={field} />
                </Select>
                {/* Beside « objet »: its fields follow its row, under its path. */}
                {onAddIn && (
                  <IconButton
                    label={t("field.addTo", { name })}
                    className="size-6 shrink-0"
                    disabled={disabled || addingIn}
                    aria-describedby={described(addInError)}
                    onClick={() => void addIn()}
                  >
                    <Plus className="size-3.5" />
                  </IconButton>
                )}
              </div>
              {asking && (
                <FirstValueForm
                  name={name}
                  value={first}
                  error={firstError}
                  described={described(firstError)}
                  disabled={disabled}
                  creating={creating}
                  onChange={(next) => {
                    setFirst(next);
                    setFirstError(undefined);
                  }}
                  onSubmit={createList}
                  onStop={stopAsking}
                />
              )}
            </div>
          )}
        </Cell>
        <FlagCell
          inCode={inCode}
          yes={field.array}
          label={t("field.array", { name })}
          choice={listing}
          disabled={disabled}
          described={described(listing.error)}
        />
        <FlagCell
          inCode={inCode}
          yes={field.optional}
          label={t("field.optional", { name })}
          choice={leaving}
          disabled={disabled}
          described={described(leaving.error)}
        />
        <ConstraintsCell
          field={field}
          disabled={disabled}
          onConstrain={onConstrain}
          onRule={onRule}
          edited
        />
        <Cell className={cn(cell, "px-1")}>
          <div className="flex h-7 items-center">
            <DocumentationButton
              field={field}
              disabled={disabled}
              onDescribe={(description) =>
                onEdit({ kind: "field-describe", ...where, description })
              }
            />
          </div>
        </Cell>
        <Cell className={cn(cell, "px-1")}>
          <div className="flex h-7 items-center">
            <RemoveButton
              label={t("field.remove", { name })}
              className="size-6 [&_svg]:size-3.5"
              disabled={disabled || removing}
              aria-describedby={described(removeError)}
              onClick={() => void remove()}
            />
          </div>
        </Cell>
      </tr>
      {error && (
        <tr>
          <Cell colSpan={7} className="px-2 pb-1.5">
            <FieldError id={errorId} className="text-xs">
              {error}
            </FieldError>
          </Cell>
        </tr>
      )}
    </>
  );
}
