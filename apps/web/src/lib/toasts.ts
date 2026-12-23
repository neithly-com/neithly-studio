import { type ReactNode, useEffect, useSyncExternalStore } from "react";

// The toasts (#471): what an action said, at the bottom right, closed by its button or by itself.
// A component owns the state of its notice and shows it here by a key; closing a toast, by hand or
// by time, calls `onClose`, which is where that state is cleared.

export interface ToastAction {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

export interface Toast {
  text: string;
  /** The part of the text that names what it is about, in bold. */
  emphasis?: string;
  icon?: ReactNode;
  /** A failure is read at once (`alert`) and stays longer. */
  tone?: "info" | "error";
  action?: ToastAction;
  /** The name of its close button. */
  closeLabel: string;
  onClose: () => void;
}

/** How long a toast stays, by its tone, when nobody closes it. */
export const TOAST_MS = { info: 8000, error: 15000 } as const;

type Toasts = readonly (readonly [string, Toast])[];

let toasts: Toasts = [];
const listeners = new Set<() => void>();

const publish = (next: Toasts) => {
  toasts = next;
  for (const listener of listeners) listener();
};

export function showToast(key: string, toast: Toast) {
  const kept = toasts.filter(([each]) => each !== key);
  const place = toasts.findIndex(([each]) => each === key);
  // Said again under the same key, it keeps its place.
  publish(
    place === -1
      ? [...kept, [key, toast]]
      : toasts.map((entry) => (entry[0] === key ? ([key, toast] as const) : entry)),
  );
}

export function hideToast(key: string) {
  if (toasts.some(([each]) => each === key)) publish(toasts.filter(([each]) => each !== key));
}

export function useToasts(): Toasts {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
  );
}

/**
 * Shows `toast` while it is defined, and takes it away when it is not, or the component goes. The
 * latest callbacks are used: a toast is drawn again with what it holds now.
 */
export function useToast(key: string, toast: Toast | undefined) {
  useEffect(() => {
    if (toast) showToast(key, toast);
    else hideToast(key);
  });
  useEffect(() => () => hideToast(key), [key]);
}
