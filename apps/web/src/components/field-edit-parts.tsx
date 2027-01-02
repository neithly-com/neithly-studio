import type { FieldKind, SchemaField } from "@repo/element-index";
import { Check, X } from "lucide-react";
import type { ComponentProps, FormEvent, RefObject } from "react";
import { useTranslation } from "react-i18next";

import { typeWords } from "#src/components/field-chips";
import { CutText } from "#src/components/ui/cut-text";
import { IconButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { wordsOf } from "#src/lib/data/type-words";

/** The name of a field in its row: written when left or on Entrée, Échap puts it back. */
export function NameField({
  path,
  number,
  draft,
  disabled,
  inputRef,
  input,
  onChange,
  onCommit,
  onPutBack,
}: {
  /** The path of a field of an object, `address.`, before its name. */
  path: string;
  /** Its place in the table, from 1: what names its name field. */
  number: number;
  draft: string;
  disabled: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  /** The attributes the write of the name sets on its field. */
  input: ComponentProps<typeof Input>;
  onChange: (name: string) => void;
  onCommit: () => void;
  /** Gives the draft up; none while the draft is what the code says. */
  onPutBack: (() => void) | undefined;
}) {
  const { t } = useTranslation("fields");
  return (
    // As wide in each row: the path of a field of an object takes from its name field.
    <span className="flex w-40 items-center gap-0.5">
      {path && (
        <CutText
          title={path}
          className="max-w-20 shrink-0 truncate font-mono text-muted-foreground"
        >
          {path}
        </CutText>
      )}
      <Input
        ref={inputRef}
        variant="inline"
        aria-label={t("field.name", { number })}
        value={draft}
        disabled={disabled}
        {...input}
        className="h-7 min-w-0 flex-1 font-mono text-xs md:text-xs"
        onChange={(event) => onChange(event.target.value)}
        onBlur={onCommit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCommit();
          } else if (event.key === "Escape" && onPutBack) {
            event.preventDefault();
            event.stopPropagation();
            onPutBack();
          }
        }}
      />
    </span>
  );
}

/** The first value a list of values is created with, asked before anything is written. */
export function FirstValueForm({
  name,
  value,
  error,
  described,
  disabled,
  creating,
  onChange,
  onSubmit,
  onStop,
}: {
  name: string;
  value: string;
  error: string | undefined;
  described: string | undefined;
  disabled: boolean;
  creating: boolean;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onStop: () => void;
}) {
  const { t } = useTranslation("fields");
  return (
    <form onSubmit={onSubmit} className="flex items-center gap-1">
      <Input
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- just asked for, by a choice
        autoFocus
        aria-label={t("field.firstValue", { name })}
        placeholder={t("value")}
        value={value}
        disabled={disabled}
        aria-describedby={described}
        aria-invalid={error ? true : undefined}
        className="h-7 min-w-0 flex-1 px-2 font-mono text-xs md:text-xs"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onStop();
          }
        }}
      />
      <IconButton
        type="submit"
        label={t("field.createList")}
        variant="outline"
        size="icon-sm"
        disabled={disabled || creating || value.trim() === ""}
      >
        <Check />
      </IconButton>
      <IconButton label={t("field.cancelList")} size="icon-sm" onClick={onStop}>
        <X />
      </IconButton>
    </form>
  );
}

/** The types a row gives a field, in the order of the one list of types. */
const KINDS: readonly FieldKind[] = [
  "text",
  "int",
  "number",
  "boolean",
  "uuid",
  "date",
  "datetime",
  "enum",
  "object",
];

/** The type a menu value stands for, none for what is not one. */
export const kindChosen = (value: string): FieldKind | undefined =>
  KINDS.find((each) => each === value);

/** A type in the words of the menu: a list of values with its count once it has values. */
function kindWords(kind: FieldKind, field: SchemaField) {
  if (kind !== "enum") return wordsOf(kind);
  return field.type === "enum" && field.values ? (typeWords(field) ?? "") : wordsOf("enum");
}

/** The options of the menu of types. */
export function KindOptions({ field }: { field: SchemaField }) {
  return KINDS.map((each) => (
    <option key={each} value={each}>
      {kindWords(each, field)}
    </option>
  ));
}
