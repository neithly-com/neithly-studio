import { Menu } from "@base-ui/react/menu";
import { ChevronDown, Plus, X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { IconButton } from "#src/components/ui/icon-button";
import { menuItem, MenuPopup, MenuRoot } from "#src/components/ui/menu";
import { Tooltip } from "#src/components/ui/tooltip";
import { WritersOnly } from "#src/components/writers-only";
import { cn } from "#src/lib/utils";

// The options of a column (required or not, unique, …) as tags: one that is there is on, its
// cross turns it off, and the « + » lists those that can be turned on.

export interface ColumnOption {
  key: "optional" | "unique" | "ignoreCase" | "private" | "array";
  label: string;
  on: boolean;
  /** Why it cannot be turned on beside those that are, in a few words. */
  unavailable?: string | undefined;
  /** What it means, where its label alone would mislead. */
  title?: string | undefined;
}

export function ColumnOptions({
  name,
  options,
  onToggle,
  field = false,
  disabled,
  children,
}: {
  /** The column, as said to a screen reader. */
  name: string;
  options: readonly ColumnOption[];
  onToggle: (key: ColumnOption["key"], on: boolean) => void;
  /** Drawn as a field of a form; else the tags alone, for a cell of a table. */
  field?: boolean;
  disabled?: boolean | undefined;
  /** More tags, that are read only here. */
  children?: ReactNode;
}) {
  const { t } = useTranslation("fields");
  const on = options.filter((option) => option.on);
  const off = options.filter((option) => !option.on);
  const add = useRef<HTMLButtonElement>(null);
  // The cross pressed goes with its tag: the focus goes to the « + », once it can take it.
  const removed = useRef(false);
  useEffect(() => {
    if (!removed.current || disabled) return;
    removed.current = false;
    add.current?.focus();
  }, [disabled, options]);
  const label = t("options.add", { name });
  return (
    <div
      role="group"
      aria-label={t("options.of", { name })}
      className={cn(
        "flex flex-wrap items-center gap-1",
        field &&
          "min-h-8 rounded-lg border border-input px-1 py-0.5 focus-within:border-ring dark:bg-input/30",
      )}
    >
      {on.map((option) => (
        <Tooltip key={option.key} content={option.title}>
          <span className="inline-flex h-6 items-center gap-0.5 rounded-md border bg-muted pr-0.5 pl-1.5 text-xs whitespace-nowrap text-foreground">
            {option.label}
            <WritersOnly>
              <IconButton
                type="button"
                label={t("options.remove", { option: option.label, name })}
                className="size-5"
                disabled={disabled}
                onClick={() => {
                  removed.current = true;
                  onToggle(option.key, false);
                }}
              >
                <X />
              </IconButton>
            </WritersOnly>
          </span>
        </Tooltip>
      ))}
      {children}
      <WritersOnly>
        {off.length > 0 && (
          <MenuRoot>
            {field ? (
              <Menu.Trigger
                ref={add}
                aria-label={label}
                disabled={disabled}
                className="flex h-6 min-w-8 flex-1 cursor-pointer items-center justify-between gap-2 rounded-md px-1.5 text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50"
              >
                <span className="truncate">{on.length === 0 && t("options.placeholder")}</span>
                <ChevronDown aria-hidden className="size-4 shrink-0" />
              </Menu.Trigger>
            ) : (
              <Menu.Trigger
                render={
                  <IconButton ref={add} type="button" label={label} className="size-6">
                    <Plus />
                  </IconButton>
                }
                disabled={disabled}
              />
            )}
            <MenuPopup className="min-w-44">
              {off.map((option) => (
                <Menu.Item
                  key={option.key}
                  title={option.title}
                  disabled={option.unavailable !== undefined}
                  className={cn(menuItem, "justify-between gap-6 data-disabled:opacity-50")}
                  onClick={() => onToggle(option.key, true)}
                >
                  {option.label}
                  {option.unavailable !== undefined && (
                    <span className="text-xs text-muted-foreground">{option.unavailable}</span>
                  )}
                </Menu.Item>
              ))}
            </MenuPopup>
          </MenuRoot>
        )}
      </WritersOnly>
    </div>
  );
}
