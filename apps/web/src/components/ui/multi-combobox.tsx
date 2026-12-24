import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { Check, X } from "lucide-react";
import { type KeyboardEvent, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { ComboboxOption } from "#src/components/ui/combobox";
import { Matched } from "#src/components/ui/completion";
import { menuItem, SURFACE } from "#src/components/ui/menu";
import { cn } from "#src/lib/utils";

/** The value of the line that makes a choice: no name of a real one holds this character. */
const CREATE = "\u0000create";

const labelOf = (option: ComboboxOption) => option.label ?? option.value;

/** Lower case, without accents, as the other bars of the console compare their words. */
const folded = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** `list` with the item at `from` put at `to`. */
function moved<T>(list: readonly T[], from: number, to: number) {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/**
 * Several choices among a list: each one picked is a chip in the field, and the field is the
 * search bar of the list under it. The chips come in the order they were picked; with `orderable`
 * that order means something (the columns of an index), so a chip is dragged to another place, or
 * moved with Alt and the arrows, and the list says so. Backspace in an empty field takes the last
 * chip off. A short list of options with a few values on or off stays boxes to tick.
 */
export function MultiCombobox({
  options,
  value,
  onValueChange,
  orderable = false,
  onCreate,
  placeholder,
  searchLabel,
  mono = false,
  disabled,
  readOnly = false,
  onKeyDown,
  id: given,
  className,
  ...aria
}: {
  options: readonly ComboboxOption[];
  /** The values picked, in order. */
  value: readonly string[];
  onValueChange: (value: string[]) => void;
  /** Whether the order of the values means something: the chips can be moved. */
  orderable?: boolean;
  /**
   * Offers to make the value typed when no choice is written like it, as the last line of the
   * list: `word` says the line, `make` picks it, among `options` from then on.
   */
  onCreate?: { word: (typed: string) => string; make: (typed: string) => void };
  /** Shown while nothing is picked. */
  placeholder?: string;
  /** Said by a screen reader when the field has no label of its own. */
  searchLabel?: string;
  /** The values are names of the code: written in the font of code. */
  mono?: boolean;
  disabled?: boolean;
  /** Never written here: its values are read, with no cross to take one off. */
  readOnly?: boolean;
  /** The keys of the field while its list is closed: with it open they belong to the list. */
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const { t } = useTranslation("common");
  const own = useId();
  const id = given ?? own;
  const off = disabled || readOnly;
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const [dragged, setDragged] = useState<number>();
  const chipsRef = useRef<HTMLDivElement>(null);
  const picked = useMemo(
    () => value.flatMap((one) => options.find((option) => option.value === one) ?? []),
    [options, value],
  );
  const query = typed.trim();
  const shown = useMemo(() => {
    if (query === "") return options;
    const words = folded(query);
    const found = options.filter((option) =>
      folded([labelOf(option), option.value, option.description ?? ""].join(" ")).includes(words),
    );
    const known = options.some((option) => labelOf(option).toLowerCase() === query.toLowerCase());
    return onCreate && !known ? [...found, { value: CREATE, label: onCreate.word(query) }] : found;
  }, [options, query, onCreate]);
  const move = (from: number, to: number) => {
    if (!orderable || from === to || to < 0 || to >= value.length) return;
    onValueChange(moved(value, from, to));
  };

  return (
    <ComboboxPrimitive.Root<ComboboxOption, true>
      multiple
      items={options}
      filteredItems={shown}
      value={picked}
      inputValue={typed}
      open={open && !off}
      openOnInputClick
      autoHighlight
      disabled={off}
      itemToStringLabel={labelOf}
      itemToStringValue={(option) => option.value}
      isItemEqualToValue={(a, b) => a.value === b.value}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setTyped("");
      }}
      onInputValueChange={(next, details) => {
        if (details.reason === "input-change") setTyped(next);
      }}
      onValueChange={(next) => {
        setTyped("");
        if (next.some((option) => option.value === CREATE)) {
          onCreate?.make(query);
          return;
        }
        onValueChange(next.map((option) => option.value));
      }}
    >
      {/* Escape closes the list and goes no further: a drawer or a popover around the field takes it
          for its own, and React bubbles the keys of the list, in its portal, up to this box. */}
      <div
        className="contents"
        onKeyDown={(event) => {
          if (open && event.key === "Escape") {
            // A drawer listens on the window and leaves an Escape that is already taken.
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <ComboboxPrimitive.Chips
          ref={chipsRef}
          // In the capture phase: the list takes its own keys (Escape) before they bubble up.
          onKeyDownCapture={(event) => {
            if (!open && event.target instanceof HTMLInputElement) onKeyDown?.(event);
          }}
          className={cn(
            "flex min-h-8 w-full flex-wrap items-center gap-1 rounded-lg border border-input bg-transparent px-1.5 py-[calc(--spacing(1)-1px)] transition-[color,background-color,border-color,box-shadow] duration-base focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 hover:border-muted-foreground has-aria-invalid:border-destructive dark:bg-input/14 pointer-coarse:min-h-11",
            off && "pointer-events-none opacity-50",
            className,
          )}
        >
          {picked.map((option, index) => (
            <ComboboxPrimitive.Chip
              key={option.value}
              draggable={orderable && !off}
              aria-keyshortcuts={orderable ? "Alt+ArrowLeft Alt+ArrowRight" : undefined}
              onDragStart={() => setDragged(index)}
              onDragEnd={() => setDragged(undefined)}
              onDragOver={(event) => {
                if (dragged !== undefined) event.preventDefault();
              }}
              onDrop={() => {
                if (dragged !== undefined) move(dragged, index);
                setDragged(undefined);
              }}
              onKeyDown={(event) => {
                if (!orderable || !event.altKey) return;
                const by = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
                if (by === 0) return;
                event.preventDefault();
                move(index, index + by);
              }}
              className={cn(
                "flex h-6 max-w-full items-center gap-0.5 rounded-md bg-muted pr-0.5 pl-2 text-xs outline-none focus-within:ring-2 focus-within:ring-ring/60 data-highlighted:ring-2 data-highlighted:ring-ring/60",
                orderable && "cursor-grab active:cursor-grabbing",
                dragged === index && "opacity-50",
                mono && "font-mono",
              )}
            >
              <span className="truncate">{labelOf(option)}</span>
              {!readOnly && (
                <ComboboxPrimitive.ChipRemove
                  aria-label={t("combobox.remove", { name: labelOf(option) })}
                  className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  <X aria-hidden className="size-3" />
                </ComboboxPrimitive.ChipRemove>
              )}
            </ComboboxPrimitive.Chip>
          ))}
          <ComboboxPrimitive.Input
            id={id}
            placeholder={picked.length === 0 ? placeholder : undefined}
            aria-label={aria["aria-label"] ?? searchLabel}
            aria-describedby={aria["aria-describedby"]}
            aria-invalid={aria["aria-invalid"]}
            autoComplete="off"
            spellCheck={false}
            className={cn(
              "h-6 min-w-24 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted-foreground md:text-sm",
              mono && "font-mono",
            )}
          />
        </ComboboxPrimitive.Chips>
        <ComboboxPrimitive.Portal>
          <ComboboxPrimitive.Positioner
            className="z-50 outline-hidden"
            sideOffset={4}
            align="start"
          >
            <ComboboxPrimitive.Popup
              className={cn(SURFACE, "w-(--anchor-width) max-w-(--available-width) p-1")}
            >
              <ComboboxPrimitive.Empty className="px-2 py-2 text-xs text-muted-foreground empty:hidden">
                {t("combobox.noMatch", { query })}
              </ComboboxPrimitive.Empty>
              <ComboboxPrimitive.List className="max-h-[min(18rem,var(--available-height))] overflow-y-auto overscroll-contain">
                {shown.map((option) => (
                  <ComboboxPrimitive.Item
                    key={option.value}
                    value={option}
                    disabled={option.disabled}
                    className={cn(menuItem, "min-h-8 text-[13px] data-disabled:opacity-50")}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={cn("truncate", mono && "font-mono")}>
                        <Matched label={labelOf(option)} typed={query} />
                      </span>
                      {option.description && (
                        <span className="text-xs text-muted-foreground">{option.description}</span>
                      )}
                    </span>
                    {option.hint && (
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {option.hint}
                      </span>
                    )}
                    <ComboboxPrimitive.ItemIndicator className="flex shrink-0">
                      <Check aria-hidden className="size-3.5 text-primary" />
                    </ComboboxPrimitive.ItemIndicator>
                  </ComboboxPrimitive.Item>
                ))}
              </ComboboxPrimitive.List>
            </ComboboxPrimitive.Popup>
          </ComboboxPrimitive.Positioner>
        </ComboboxPrimitive.Portal>
      </div>
    </ComboboxPrimitive.Root>
  );
}
