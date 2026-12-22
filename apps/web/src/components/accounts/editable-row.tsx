import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { cn } from "#src/lib/utils";

/**
 * A line of the profile that reads as text and is replaced by its form, unfolded in place, with "Edit": the name, the
 * address, the password. `children` is the form, given `close` to call when it is saved or
 * cancelled. The form is not in the page while closed, so a field never gets focus unseen.
 */
export function EditableRow({
  label,
  value,
  action,
  children,
}: {
  label: string;
  value: ReactNode;
  /** The text of the button, "Edit" unless it says better (setting a first password). */
  action?: string;
  children: (close: () => void) => ReactNode;
}) {
  const { t } = useTranslation("accounts");
  const [open, setOpen] = useState(false);
  const edit = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    // The button and the form replace each other: keyboard focus follows, instead of falling to the page.
    if (wasOpen.current && !open) edit.current?.focus();
    wasOpen.current = open;
  }, [open]);
  return (
    <div className="border-t first:border-t-0">
      {!open && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
          <div className="w-32 shrink-0 text-sm text-muted-foreground max-sm:w-full">{label}</div>
          <div className="min-w-0 grow text-sm break-words">{value}</div>
          <Button
            ref={edit}
            variant="outline"
            size="sm"
            aria-label={action ? undefined : t("profile.editField", { field: label })}
            onClick={() => setOpen(true)}
          >
            {action ?? t("profile.edit")}
          </Button>
        </div>
      )}
      {open && <Unfold>{children(() => setOpen(false))}</Unfold>}
    </div>
  );
}

/**
 * Grows from nothing to its height when it mounts. The grid row goes from 0fr to 1fr, which is
 * animated where `height: auto` is not. Without motion allowed, it is there at once.
 */
function Unfold({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.querySelector("input")?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-fast ease-move motion-reduce:transition-none",
        shown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div ref={body} className="min-h-0 overflow-hidden">
        <div className="px-4 py-4">{children}</div>
      </div>
    </div>
  );
}

/** The two buttons that end a form of the profile: cancelling it, saving it. */
export function RowActions({ close, save }: { close: () => void; save: ReactNode }) {
  const { t } = useTranslation("accounts");
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" onClick={close}>
        {t("profile.cancel")}
      </Button>
      {save}
    </div>
  );
}
