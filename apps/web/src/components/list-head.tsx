import { Search } from "lucide-react";
import type { ReactNode } from "react";

import { PageHeading } from "#src/components/page-heading";
import { Input } from "#src/components/ui/input";

/**
 * The head every list page shares, as the Runs page draws it (docs/dev/interface.md): the title,
 * its search and its views or its main action on one line, then the compact filters, with a note
 * (how many are shown) at their end, then the list. It holds no state of the list: loading, error
 * and empty states go under it, each on its own, and the title stays through all of them.
 */
export function ListHead({
  title,
  beside,
  search,
  aside,
  filters,
  note,
}: {
  /** Left out where the page has its heading elsewhere (the tabs of the extensions). */
  title?: ReactNode;
  /** Next to the title, which has a line of its own on a phone: a control that stays with it. */
  beside?: ReactNode;
  /** The search of the list: a `QueryBar` or a `SearchField`. */
  search?: ReactNode;
  /** What acts on the whole list, at the end of the first line: views, a main action. */
  aside?: ReactNode;
  /** The facets and the chips, on the line under. */
  filters?: ReactNode;
  /** A short summary of what is shown, at the end of the filters line . */
  note?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-start gap-2">
        {/* As tall as the controls of the line (30 px), its heading centred in it: at the top, so
            that a search bar that grows (chips, what it could not read) leaves it in place. */}
        {title !== undefined && (
          <div className="flex min-h-8 items-center gap-2 self-start max-md:basis-full pointer-coarse:min-h-11">
            <PageHeading className="mr-2">{title}</PageHeading>
            {beside && <div className="ml-auto">{beside}</div>}
          </div>
        )}
        {search}
        {aside && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{aside}</div>
        )}
      </div>
      {(filters || note) && (
        <div className="flex flex-wrap items-center gap-2">
          {filters}
          {note && (
            <span className="text-xs whitespace-nowrap text-muted-foreground max-md:basis-full md:ml-auto">
              {note}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The search of a list that has no query language: a field with its icon, taking the free width as
 * the query bar of the runs does, so that every list draws its search the same.
 */
export function SearchField({
  label,
  placeholder,
  value,
  onChange,
  maxLength,
}: {
  label: string;
  placeholder?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number | undefined;
}) {
  return (
    <label className="relative flex min-w-48 flex-1 items-center">
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden
        className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground"
      />
      <Input
        type="search"
        value={value}
        placeholder={placeholder ?? label}
        autoComplete="off"
        spellCheck={false}
        {...(maxLength === undefined ? {} : { maxLength })}
        className="pl-8"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
