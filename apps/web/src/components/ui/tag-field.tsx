import { Trash2 } from "lucide-react";
import { type KeyboardEvent, useId, useRef, useState } from "react";

import { Matched } from "#src/components/ui/completion";
import { cn } from "#src/lib/utils";

/** Lower case, without accents: `Clients` and `clients` are one tag, as the API keeps them. */
const folded = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** How many propositions the list shows at most: more is narrowed by typing. */
const SHOWN = 8;

/**
 * A field of tags: each tag a chip with a trash button, typed and added with Enter or a comma,
 * the last one taken off with Backspace in an empty field. The tags of elsewhere (`known`) are
 * proposed under it as one types, so that the same word is written the same way everywhere.
 */
export function TagField({
  id,
  value,
  known,
  max,
  invalid = false,
  disabled = false,
  placeholder,
  describedBy,
  words,
  onChange,
}: {
  id: string;
  value: readonly string[];
  /** The tags to propose: those already used elsewhere. */
  known: readonly string[];
  max: number;
  invalid?: boolean;
  disabled?: boolean;
  placeholder?: string;
  describedBy?: string;
  words: { remove: (tag: string) => string; propositions: string };
  onChange: (next: string[]) => void;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Whether the arrows chose a proposition: Enter takes it then, else what was typed.
  const [navigated, setNavigated] = useState(false);
  const has = (tag: string) => value.some((own) => folded(own) === folded(tag));
  const full = value.length >= max;
  const propositions = known
    .filter((tag) => !has(tag) && folded(tag).includes(folded(typed.trim())))
    .slice(0, SHOWN);
  const shown = open && !full && propositions.length > 0;
  const add = (tag: string) => {
    const clean = tag.trim();
    setTyped("");
    setActive(0);
    setNavigated(false);
    if (clean === "" || has(clean) || full) return;
    // A tag known elsewhere keeps the case it has there.
    onChange([...value, known.find((other) => folded(other) === folded(clean)) ?? clean]);
  };
  const remove = (tag: string) => {
    onChange(value.filter((own) => own !== tag));
    input.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && shown) {
      event.preventDefault();
      setNavigated(true);
      setActive((at) => (at + 1) % propositions.length);
    } else if (event.key === "ArrowUp" && shown) {
      event.preventDefault();
      setNavigated(true);
      setActive((at) => (at - 1 + propositions.length) % propositions.length);
    } else if (event.key === "Enter" || event.key === ",") {
      // Enter in an empty field is left to the form: it saves.
      if (event.key === "Enter" && typed.trim() === "" && !navigated) return;
      event.preventDefault();
      add(shown && navigated ? propositions[active]! : typed);
    } else if (event.key === "Tab" && typed.trim() !== "") {
      add(typed);
    } else if (event.key === "Escape" && shown) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Backspace" && typed === "" && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  };
  return (
    <div className="relative">
      {/* The box looks as a field: a click anywhere in it types in it. */}
      {/* Its box draws the border of the field, as the query bar's does around its chips. */}
      <div
        data-slot="query-field"
        data-invalid={invalid || undefined}
        className={cn(
          "flex min-h-8 w-full flex-wrap items-center gap-1 rounded-lg border border-input bg-transparent px-1.5 py-0.5 transition-[border-color,box-shadow] duration-base focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 hover:border-muted-foreground data-invalid:border-destructive dark:bg-input/14 pointer-coarse:min-h-11 pointer-coarse:py-0",
          disabled && "pointer-events-none opacity-50",
        )}
        onClick={() => input.current?.focus()}
      >
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex h-6 items-center gap-0.5 rounded-md border bg-secondary pr-0.5 pl-2 text-xs font-medium text-secondary-foreground"
          >
            {tag}
            {!disabled && (
              <button
                type="button"
                aria-label={words.remove(tag)}
                className="hit-area inline-flex size-5 items-center justify-center rounded text-destructive hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                onClick={(event) => {
                  event.stopPropagation();
                  remove(tag);
                }}
              >
                <Trash2 aria-hidden className="size-3" />
              </button>
            )}
          </span>
        ))}
        <input
          ref={input}
          id={id}
          role="combobox"
          aria-expanded={shown}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown ? `${listId}-${active}` : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          value={typed}
          disabled={disabled || full}
          placeholder={value.length === 0 ? placeholder : undefined}
          className="h-[max(1.5rem,24px)] min-w-24 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed md:text-sm pointer-coarse:h-11"
          onChange={(event) => {
            setTyped(event.target.value);
            setActive(0);
            setNavigated(false);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // A word left typed is a tag: it is not lost by clicking away.
            if (typed.trim() !== "") add(typed);
            setOpen(false);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label={words.propositions}
        hidden={!shown}
        className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-auto rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md"
      >
        {propositions.map((tag, index) => (
          <li
            key={tag}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            className="cursor-pointer rounded-md px-2 py-1.5 aria-selected:bg-accent aria-selected:text-accent-foreground"
            // Before the blur of the field, which would close the list first.
            onMouseDown={(event) => {
              event.preventDefault();
              add(tag);
            }}
            onMouseEnter={() => setActive(index)}
          >
            <Matched label={tag} typed={typed.trim()} />
          </li>
        ))}
      </ul>
    </div>
  );
}
