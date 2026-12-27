import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Dialog } from "@base-ui/react/dialog";
import { type ReactNode, useState } from "react";

import { cn } from "#src/lib/utils";

/** Closed by a pointer: a click outside, or on its close button (a key gives a click of detail 0). */
function byPointer(details: Dialog.Root.ChangeEventDetails) {
  return (
    details.reason === "outside-press" ||
    (details.reason === "close-press" &&
      details.event instanceof MouseEvent &&
      details.event.detail > 0)
  );
}

export type DialogSize = "standard" | "large";

/**
 * The two widths of a dialog (`docs/dev/interface.md`): 32rem and 48rem, which are 480 and 720 px
 * at the console's 15 px root font, and 2rem less than the screen on a phone. A working window
 * (jobs, changes, conflicts, problems) is not a form: it sets its own width with `className`, which
 * wins over this one.
 */
export const dialogWidth: Record<DialogSize, string> = {
  standard: "max-w-[min(calc(100vw-2rem),32rem)]",
  large: "max-w-[min(calc(100vw-2rem),48rem)]",
};

/**
 * A modal dialog of the app: its backdrop, its surface and its motion, in one place. It comes in
 * with a short fade and scale (a fade alone when the viewer asks for less motion). Closed from the
 * keyboard (Escape, Enter, a shortcut), it goes at once: Base UI keeps the focus in a closing popup
 * until it unmounts, and a key typed during a fade would land in it. Closed with a pointer, it
 * fades out. An `alert` asks before something that cannot be undone: a click outside does not close
 * it, and a screen reader says it is an alert.
 */
export function DialogShell({
  open,
  onOpenChange,
  alert = false,
  label,
  placement = "center",
  size = "standard",
  className,
  viewportClassName,
  initialFocus,
  finalFocus,
  children,
}: {
  open: boolean;
  /** Asked to open or close: by what, in `details.reason` (`close-press`, `escape-key`…). */
  onOpenChange: (open: boolean, details: Dialog.Root.ChangeEventDetails) => void;
  alert?: boolean;
  /** Its accessible name, when it has no `Dialog.Title`. */
  label?: string;
  /** In the middle of the screen, or high, for a palette whose height follows what it finds. */
  placement?: "center" | "top";
  /** `standard` for a confirmation or a short form, `large` for steps, tables, trees or previews. */
  size?: DialogSize;
  className?: string;
  viewportClassName?: string;
  /** What takes the focus as it opens: by default, its first control. */
  initialFocus?: Dialog.Popup.Props["initialFocus"];
  finalFocus?: Dialog.Popup.Props["finalFocus"];
  children: ReactNode;
}) {
  const [pointerClose, setPointerClose] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPointerClose(false);
    }
  }
  // `open` is already false while Base UI plays the exit: the entrance is never made instant.
  const instant = !open && !pointerClose ? "" : undefined;
  const change = (next: boolean, details: Dialog.Root.ChangeEventDetails) => {
    // Échap closes the list of a <select>, which the browser does not keep from the page: it does
    // not close the dialog too (gardening test of 2026-12-14, J5).
    if (
      !next &&
      details.reason === "escape-key" &&
      details.event.target instanceof HTMLSelectElement
    ) {
      return;
    }
    setPointerClose(!next && byPointer(details));
    onOpenChange(next, details);
  };
  const portal = (
    <Dialog.Portal>
      <Dialog.Backdrop
        data-instant={instant}
        className="fixed inset-0 z-50 bg-black/50 motion-backdrop"
      />
      <Dialog.Viewport
        className={cn(
          // It scrolls a dialog taller than the screen, whose last buttons were out of reach.
          "fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-2",
          // The small viewport: the place stays as the bars of a mobile browser come and go.
          placement === "top" ? "pt-[12svh] pb-4" : "py-4",
          viewportClassName,
        )}
      >
        <Dialog.Popup
          aria-label={label}
          data-instant={instant}
          initialFocus={initialFocus}
          finalFocus={finalFocus}
          className={cn(
            "w-full motion-popup rounded-xl border bg-popover text-popover-foreground shadow-2xl outline-none",
            // In the middle by its margins, not by the viewport: taller than the screen, it starts
            // at its top, where `items-center` cut it above the screen. Never taller than the
            // screen: its content scrolls inside it, under `DialogActions`, which stays in view.
            placement === "top"
              ? "max-h-[calc(100svh-12svh-1rem)] origin-top overflow-y-auto"
              : "my-auto max-h-[calc(100svh-2rem)] origin-center overflow-y-auto",
            dialogWidth[size],
            className,
          )}
        >
          {children}
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>
  );
  return alert ? (
    <AlertDialog.Root open={open} onOpenChange={change}>
      {portal}
    </AlertDialog.Root>
  ) : (
    <Dialog.Root open={open} onOpenChange={change}>
      {portal}
    </Dialog.Root>
  );
}

/**
 * The buttons that end a dialog, at its right: stuck to the bottom edge of the dialog, so that a
 * form taller than the screen scrolls under them and "Create" is never out of reach. It cancels
 * the padding of the dialog (`p-5`, the one every dialog has) to reach its edges.
 */
export function DialogActions({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t bg-popover px-5 py-3",
        className,
      )}
    >
      {children}
    </div>
  );
}
