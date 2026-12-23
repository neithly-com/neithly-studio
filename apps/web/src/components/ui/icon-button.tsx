import { Trash2 } from "lucide-react";
import type { ComponentProps } from "react";

import { Button } from "#src/components/ui/button";
import { Tooltip } from "#src/components/ui/tooltip";
import { ariaKeyShortcuts, keyLabel, KEYMAP } from "#src/lib/ui/keymap";
import { cn } from "#src/lib/utils";

/**
 * A button that shows only an icon: `label` is its name, for a screen reader and its tooltip (`title`, when it says more). The
 * key of `shortcut`, read from the keymap, is in its tooltip (« Relire maintenant (R) ») and in
 * `aria-keyshortcuts`, not in its name. Its target is 24 px at least with a mouse and 44 px on a
 * touch screen, from the sizes of `Button`.
 */
export function IconButton({
  label,
  shortcut,
  title,
  variant = "ghost",
  size = "icon-xs",
  ...props
}: Omit<ComponentProps<typeof Button>, "aria-label" | "size"> & {
  label: string;
  shortcut?: keyof typeof KEYMAP;
  size?: "icon-xs" | "icon-sm" | "icon";
}) {
  return (
    <Tooltip
      content={title ?? (shortcut ? `${label} (${keyLabel(KEYMAP[shortcut].keys)})` : label)}
    >
      <Button
        variant={variant}
        size={size}
        aria-label={label}
        aria-keyshortcuts={shortcut && ariaKeyShortcuts(KEYMAP[shortcut].keys)}
        {...props}
      />
    </Tooltip>
  );
}

/**
 * The button that deletes or removes what it stands beside (docs/dev/interface.md): a red trash,
 * never a cross, which closes or clears. Its label says what goes: « Retirer la colonne total ».
 */
export function RemoveButton({
  className,
  ...props
}: Omit<ComponentProps<typeof IconButton>, "children" | "variant">) {
  return (
    <IconButton className={cn("text-destructive hover:text-destructive", className)} {...props}>
      <Trash2 aria-hidden />
    </IconButton>
  );
}
