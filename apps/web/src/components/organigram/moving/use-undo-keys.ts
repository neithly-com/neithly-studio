import { useEffect, useEffectEvent } from "react";

/** What takes the keys itself: a field takes back its own typing, a menu or a dialog holds them. */
const TAKES_KEYS =
  'input, textarea, select, [contenteditable="true"], .cm-editor, [role="dialog"], [role="menu"]';

/**
 * Ctrl Z, and Ctrl Shift Z or Ctrl Y, on the pile and the organigramme (#1106): they take back the
 * last change of the file and make it again, as in its code, which the view hides. On the window: a
 * part that moved is drawn afresh, and the focus it had is gone.
 */
export function useUndoKeys(active: boolean, onUndo: () => void, onRedo: () => void) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!active || event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) {
      return;
    }
    if (event.target instanceof Element && event.target.closest(TAKES_KEYS)) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    if (key === "y" || event.shiftKey) onRedo();
    else onUndo();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
}
