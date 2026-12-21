import { X } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "#src/components/ui/button";
import { IconButton } from "#src/components/ui/icon-button";
import { TOAST_MS, type Toast, useToasts } from "#src/lib/toasts";
import { cn } from "#src/lib/utils";

function ToastItem({ toast }: { toast: Toast }) {
  const tone = toast.tone ?? "info";
  // Counted again when its text changes: a new thing said is shown for the whole time.
  const close = useRef(toast.onClose);
  useEffect(() => {
    close.current = toast.onClose;
  });
  useEffect(() => {
    const timer = setTimeout(() => close.current(), TOAST_MS[tone]);
    return () => clearTimeout(timer);
  }, [toast.text, tone]);
  return (
    <div
      // Said in the region around it, a polite one; a failure is read at once.
      role={tone === "error" ? "alert" : undefined}
      className="pointer-events-auto flex w-80 max-w-full animate-appear items-center gap-2 rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg"
    >
      <p className={cn("min-w-0 flex-1 break-words", tone === "error" && "text-destructive")}>
        {toast.text}
      </p>
      {toast.action && (
        <Button
          variant="outline"
          size="xs"
          disabled={toast.action.disabled}
          onClick={toast.action.onClick}
        >
          {toast.action.label}
        </Button>
      )}
      <IconButton label={toast.closeLabel} onClick={toast.onClose}>
        <X aria-hidden />
      </IconButton>
    </div>
  );
}

/**
 * The toasts at the bottom right of every page, one under the other. In the root layout. Its
 * region is always in the page, empty before the first: a screen reader does not read a live region
 * created with its text, and the notices that moved here (a merge, a command, the formatter) were
 * read as they came.
 */
export function Toasts() {
  const toasts = useToasts();
  return (
    <div
      role="status"
      className="pointer-events-none fixed right-4 bottom-[max(1rem,var(--safe-bottom))] z-60 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2"
    >
      {toasts.map(([key, toast]) => (
        <ToastItem key={key} toast={toast} />
      ))}
    </div>
  );
}
