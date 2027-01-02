import { fieldKindOf, type SchemaField } from "@repo/element-index";

import { CutText } from "#src/components/ui/cut-text";
import { i18n } from "#src/i18n/i18n";
import { wordsOf as wordsByKey } from "#src/i18n/words";
import { wordsOf } from "#src/lib/data/type-words";
import { formatCount } from "#src/lib/format";

/** The formats of a text, in the words of the popover's « Format ». */
const FORMATS: Record<string, string> = wordsByKey(
  ["email", "url", "uuid", "date", "datetime", "ip"] as const,
  (format) => i18n.t(`fields:formats.${format}`),
);

/**
 * The type of a field in words, those of the one list of types: « texte », « uuid »,
 * « liste · 3 valeurs »; none for a schema in code.
 */
export function typeWords(field: SchemaField) {
  const kind = fieldKindOf(field);
  if (kind === undefined) return undefined;
  if (kind === "enum" && field.values) {
    return i18n.t("fields:chips.list", { count: field.values.length });
  }
  return wordsOf(kind);
}

/** A constraint as a chip: its words, and the code it stands for when the words do not say it. */
export interface Chip {
  label: string;
  title?: string;
}

/** « 3–80 car. », « 2 éléments min. »: a range, or the one bound there is. */
export function range(
  min: number | undefined,
  max: number | undefined,
  unit: "characters" | "items",
) {
  if (min !== undefined && max !== undefined) {
    return min === max
      ? i18n.t(`fields:chips.${unit}.exactly`, { count: min })
      : i18n.t(`fields:chips.${unit}.between`, { min, max });
  }
  if (min !== undefined) return i18n.t(`fields:chips.${unit}.atLeast`, { count: min });
  if (max !== undefined) return i18n.t(`fields:chips.${unit}.atMost`, { count: max });
  return undefined;
}

/**
 * The constraints of a field as chips, in the order of the popover: its format, its bounds, whole
 * or a multiple, its pattern, how many elements its list holds, its default, then its rules in
 * code.
 */
export function chipsOf(field: SchemaField): Chip[] {
  const chips: Chip[] = [];
  // The format of a day, an uuid, a moment is its type.
  if (field.format && fieldKindOf(field) === "text") {
    chips.push({ label: FORMATS[field.format] ?? field.format });
  }
  if (field.type === "text") {
    const length = range(field.min?.value, field.max?.value, "characters");
    if (length) chips.push({ label: length });
  } else {
    if (field.min) {
      chips.push({ label: `${field.min.exclusive ? ">" : "≥"} ${formatCount(field.min.value)}` });
    }
    if (field.max) {
      chips.push({ label: `${field.max.exclusive ? "<" : "≤"} ${formatCount(field.max.value)}` });
    }
  }
  // A date's bounds, included as a number's are.
  if (field.after !== undefined) chips.push({ label: `≥ ${field.after}` });
  if (field.before !== undefined) chips.push({ label: `≤ ${field.before}` });
  if (field.multipleOf !== undefined) {
    chips.push({ label: i18n.t("fields:chips.multipleOf", { value: field.multipleOf }) });
  }
  if (field.pattern) chips.push({ label: i18n.t("fields:chips.pattern"), title: field.pattern });
  const items = range(field.items?.min, field.items?.max, "items");
  if (items) chips.push({ label: items });
  if (field.items?.unique) chips.push({ label: i18n.t("fields:chips.unique") });
  if (field.defaultCode !== undefined) {
    chips.push({
      label: i18n.t("fields:chips.default", { code: field.defaultCode }),
      title: field.defaultCode,
    });
  }
  for (const rule of field.rules ?? []) {
    chips.push({ label: i18n.t("fields:chips.code", { name: rule.name }), title: rule.code });
  }
  return chips;
}

/** The constraints as a list: none drawn when there is none. */
export function Chips({ chips }: { chips: readonly Chip[] }) {
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1">
      {chips.map((chip, index) => (
        <CutText
          as="li"
          // oxlint-disable-next-line react/no-array-index-key -- two rules may share a method
          key={index}
          title={chip.title}
          className="inline-flex h-5 max-w-56 items-center truncate rounded-md border bg-muted px-1.5 font-mono text-[11px] text-foreground/85"
        >
          {chip.label}
        </CutText>
      ))}
    </ul>
  );
}
