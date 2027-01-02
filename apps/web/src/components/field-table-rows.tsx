import type { SchemaField } from "@repo/element-index";
import { useTranslation } from "react-i18next";

import type { EditRule } from "#src/components/code-rules";
import { chipsOf, Chips, typeWords } from "#src/components/field-chips";
import {
  type Constrain,
  ConstraintsButton,
  constrainable,
} from "#src/components/field-constraints";
import { DocumentationButton, documented } from "#src/components/field-documentation";
import { Cell, RowHead } from "#src/components/table/cells";
import { Checkbox } from "#src/components/ui/checkbox";
import { CutText } from "#src/components/ui/cut-text";
import { cn } from "#src/lib/utils";

export function YesNo({ yes }: { yes: boolean | undefined }) {
  const { t } = useTranslation("fields");
  return yes ? <span>{t("yes")}</span> : <span className="text-muted-foreground">{t("no")}</span>;
}

// Padded as shadcn's tables are: its seven columns fit the editor of a 1280 px screen.
export const head = "px-2 py-1.5 font-medium whitespace-nowrap";
export const cell = "px-2 py-1.5 align-top text-xs";

/** A field as it is read: its name, its type, its list, whether it may be left out, its chips. */
export function ReadRow({
  field,
  disabled,
  onConstrain,
  onRule,
  documentation,
}: {
  field: SchemaField;
  disabled: boolean;
  onConstrain?: Constrain | undefined;
  onRule?: EditRule | undefined;
  /** The table has a column of documentation: some field has some. */
  documentation: boolean;
}) {
  const type = typeWords(field);
  // The fields of an object follow it, under its path: `items[].product_id`.
  const path = field.parent === undefined ? "" : `${field.parent}.`;
  return (
    <tr>
      <RowHead className={cn(cell, "font-mono")}>
        {path && <span className="text-muted-foreground">{path}</span>}
        {field.name}
      </RowHead>
      <Cell className={cn(cell, "whitespace-nowrap")}>
        <TypeWords field={field} type={type} />
      </Cell>
      <Cell className={cell}>
        <YesNo yes={field.array} />
      </Cell>
      <Cell className={cell}>
        <YesNo yes={field.optional} />
      </Cell>
      <ConstraintsCell
        field={field}
        disabled={disabled}
        onConstrain={onConstrain}
        onRule={onRule}
      />
      {documentation && (
        <Cell className={cn(cell, "px-1")}>
          {documented(field) && <DocumentationButton field={field} disabled={disabled} />}
        </Cell>
      )}
    </tr>
  );
}

/** The type of a field as words; the zod of one the reader does not read. */
export function TypeWords({ field, type }: { field: SchemaField; type: string | undefined }) {
  return (
    type ?? (
      // What the reader does not read: its zod says what it is.
      <CutText
        as="code"
        title={field.code}
        className="block max-w-36 truncate font-mono text-muted-foreground"
      >
        {field.code}
      </CutText>
    )
  );
}

export function ConstraintsCell({
  field,
  disabled,
  onConstrain,
  onRule,
  edited = false,
}: {
  field: SchemaField;
  disabled: boolean;
  onConstrain?: Constrain | undefined;
  onRule?: EditRule | undefined;
  /** In a row that changes its field: as high as its controls, centred on them. */
  edited?: boolean;
}) {
  return (
    <Cell className={cell}>
      <div className={cn("flex gap-1", edited ? "min-h-7 items-center" : "items-start")}>
        <Chips chips={chipsOf(field)} />
        {onConstrain && constrainable(field, onRule !== undefined) && (
          <ConstraintsButton
            field={field}
            disabled={disabled}
            onConstrain={onConstrain}
            onRule={onRule}
          />
        )}
      </div>
    </Cell>
  );
}

/** A checkbox of a row, written when it changes: « Tableau », « Facultatif ». */
export function RowCheckbox({
  label,
  checked,
  disabled,
  described,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  described: string | undefined;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex h-7 items-center">
      <Checkbox
        aria-label={label}
        checked={checked}
        disabled={disabled}
        aria-describedby={described}
        onChange={(event) => onChange(event.target.checked)}
      />
    </div>
  );
}

/**
 * The cell of a box of the row, « Tableau » or « Facultatif », written when it changes. The reader
 * does not tell a field in code a list, nor one that may be left out: its cell only says it.
 */
export function FlagCell({
  inCode,
  yes,
  label,
  choice,
  disabled,
  described,
}: {
  inCode: boolean;
  yes: boolean | undefined;
  label: string;
  choice: { choice: boolean; choose: (checked: boolean) => void };
  disabled: boolean;
  described: string | undefined;
}) {
  return (
    <Cell className={cell}>
      {inCode ? (
        <div className="flex h-7 items-center">
          <YesNo yes={yes} />
        </div>
      ) : (
        <RowCheckbox
          label={label}
          checked={choice.choice}
          disabled={disabled}
          described={described}
          onChange={choice.choose}
        />
      )}
    </Cell>
  );
}
