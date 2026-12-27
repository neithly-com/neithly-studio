import { useCallback, useEffect, useRef } from "react";

/** The part of the draft queue a typed text goes through. */
interface SaveQueue {
  save: (write: () => Promise<void>, text: string) => void;
  retryNow: () => void;
}

/**
 * Typing waits a moment before it is saved, so that a burst of keys is one save. What waits is
 * kept here, saved at once on demand, dropped when the draft it was typed over goes, and saved
 * when the pane is left: through the queue, after the save already on its way.
 *
 * `setQueued` tells the pane that a text waits (a state of its own: the pane reads it early).
 * `persist` is read when a save runs, not when the text was typed, so it is the latest one.
 */
export function useWaitingSave(
  queue: SaveQueue,
  persist: (text: string) => () => Promise<void>,
  delayMs: number,
  setQueued: (queued: boolean) => void,
) {
  const pending = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latestPersist = useRef(persist);
  useEffect(() => {
    latestPersist.current = persist;
  });

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pending.current !== undefined) {
        queue.save(latestPersist.current(pending.current), pending.current);
      }
    },
    [queue],
  );

  /** What waits to be saved is dropped: it goes with the draft, or was typed before a merge. */
  const drop = useCallback(() => {
    clearTimeout(timer.current);
    pending.current = undefined;
    setQueued(false);
  }, [setQueued]);

  /** A text typed: it is saved once the typing pauses. */
  const wait = (text: string) => {
    pending.current = text;
    setQueued(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      pending.current = undefined;
      setQueued(false);
      queue.save(latestPersist.current(text), text);
    }, delayMs);
  };

  /** What waits is saved at once; with nothing waiting, a save that failed is tried again. */
  const flush = () => {
    const waiting = pending.current;
    if (waiting === undefined) {
      queue.retryNow();
      return;
    }
    drop();
    queue.save(latestPersist.current(waiting), waiting);
  };

  return { pending, wait, flush, drop };
}
