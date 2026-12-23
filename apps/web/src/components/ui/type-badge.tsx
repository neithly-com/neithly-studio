import {
  Braces,
  CalendarDays,
  Clock,
  Fingerprint,
  Hash,
  Link2,
  List,
  ListChecks,
  type LucideIcon,
  ToggleLeft,
  Type,
} from "lucide-react";
import type { ReactNode } from "react";

import { CutText } from "#src/components/ui/cut-text";
import { Tooltip } from "#src/components/ui/tooltip";
import { cn } from "#src/lib/utils";

// How a type is written wherever one is shown: its icon and its colour, those of the type
// (a text, a number, a yes or no…), then its name. One component, so that the same type looks the
// same in a drawer, a list of references, the table of the fields of an event, a column.

/** What a type is, for its icon and its colour: the base types, a list, an object or a name. */
export type TypeFamily =
  | "text"
  | "number"
  | "boolean"
  | "date"
  | "moment"
  | "uuid"
  | "choice"
  | "relation"
  | "list"
  | "object";

const FAMILIES: Record<string, TypeFamily> = {
  string: "text",
  text: "text",
  varchar: "text",
  char: "text",
  citext: "text",
  number: "number",
  int: "number",
  integer: "number",
  smallint: "number",
  bigint: "number",
  serial: "number",
  decimal: "number",
  numeric: "number",
  real: "number",
  float: "number",
  doublePrecision: "number",
  boolean: "boolean",
  bool: "boolean",
  date: "date",
  datetime: "moment",
  moment: "moment",
  timestamp: "moment",
  Date: "moment",
  uuid: "uuid",
  enum: "choice",
  relation: "relation",
};

/** The family of a type as written (`string`, `string | null`, `Order[]`, `uuid`, `Input`). */
export function familyOf(type: string): TypeFamily {
  const parts = type
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part !== "null" && part !== "undefined");
  const [only, ...rest] = parts;
  if (only === undefined || rest.length > 0) return "object";
  if (only.endsWith("[]") || only.startsWith("Array<")) return "list";
  return FAMILIES[only] ?? postgresFamily(only) ?? "object";
}

/** The types of a column as Postgres names them (`character varying`, `timestamp with time zone`). */
function postgresFamily(type: string): TypeFamily | undefined {
  if (/^(?:character|text|varchar|char|citext|name)/.test(type)) return "text";
  if (/^(?:timestamp|time)/.test(type)) return "moment";
  if (
    /^(?:smallint|integer|bigint|int[248]?|smallserial|serial|bigserial|numeric|decimal|real|double|float|money)/.test(
      type,
    )
  )
    return "number";
  if (type.startsWith("bool")) return "boolean";
  if (/\[\]$|^ARRAY/.test(type)) return "list";
  return undefined;
}

const LOOKS: Record<TypeFamily, { icon: LucideIcon; color: string }> = {
  text: { icon: Type, color: "text-code-string" },
  number: { icon: Hash, color: "text-code-number" },
  boolean: { icon: ToggleLeft, color: "text-code-literal" },
  date: { icon: CalendarDays, color: "text-code-key" },
  moment: { icon: Clock, color: "text-code-key" },
  uuid: { icon: Fingerprint, color: "text-code-key" },
  choice: { icon: ListChecks, color: "text-code-literal" },
  relation: { icon: Link2, color: "text-code-key" },
  list: { icon: List, color: "text-code-number" },
  object: { icon: Braces, color: "text-code-literal" },
};

/**
 * The icon of a type alone, for what cannot hold more: the option of a list of types (drawn by the
 * page where the browser lets it, else only its words show).
 */
export function TypeIcon({
  type,
  family = familyOf(type),
  className,
}: {
  type: string;
  family?: TypeFamily;
  className?: string;
}) {
  const { icon: Icon, color } = LOOKS[family];
  return <Icon aria-hidden className={cn("size-3.5 shrink-0", color, className)} />;
}

/**
 * A type: its icon, then its name, both in the colour of its family. `onOpen` makes a named type
 * (a data type of the project) a button that goes to its definition; a base type has none.
 */
export function TypeBadge({
  type,
  family = familyOf(type),
  onOpen,
  iconOnly = false,
  inline = false,
  className,
}: {
  type: string;
  family?: TypeFamily;
  onOpen?: (() => void) | undefined;
  /** The icon alone, its name in the title: where the room is short. */
  iconOnly?: boolean;
  /** In the flow of a sentence: no box of its own, so that the sentence reads as one text. */
  inline?: boolean;
  className?: string;
}) {
  const { icon: Icon, color } = LOOKS[family];
  if (inline) {
    return (
      <span className={cn(color, className)}>
        <Icon aria-hidden className="mr-1 inline size-[1em] align-[-0.125em]" />
        <span className="font-mono">{type}</span>
      </span>
    );
  }
  const body: ReactNode = (
    <>
      {/* Alone, the icon is all there is to read; beside its name, it takes the size of the text
          and stays out of the line's baseline, or the name sits off the text around it. */}
      <Icon
        aria-hidden
        className={cn("shrink-0", iconOnly ? "size-3.5" : "size-[1em] self-center")}
      />
      {!iconOnly && <span className="truncate font-mono">{type}</span>}
    </>
  );
  const shared = cn(
    "inline-flex min-w-0 gap-1",
    iconOnly ? "items-center" : "items-baseline",
    color,
    className,
  );
  if (iconOnly) {
    // No text to cut: the name is the tooltip's, and the accessible name of what has no text.
    const open = cn(
      shared,
      "rounded-sm underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
    );
    return (
      <Tooltip content={type}>
        {onOpen ? (
          <button type="button" aria-label={type} className={open} onClick={onOpen}>
            {body}
          </button>
        ) : (
          <span role="img" aria-label={type} className={shared}>
            {body}
          </span>
        )}
      </Tooltip>
    );
  }
  return onOpen ? (
    <CutText
      as="button"
      type="button"
      title={type}
      className={cn(
        shared,
        "rounded-sm underline-offset-2 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
      )}
      onClick={onOpen}
    >
      {body}
    </CutText>
  ) : (
    <CutText title={type} className={shared}>
      {body}
    </CutText>
  );
}
