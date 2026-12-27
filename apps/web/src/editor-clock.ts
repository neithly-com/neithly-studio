import { onTestFinished, vi } from "vitest";

/**
 * A clock for a test of the editor that waits out a pause (the one before a save, the one before
 * a retry) without waiting for it: call it first in the test, before the page renders, then
 * advance it where the test used to sleep. The clock still moves by itself, so the requests and
 * the renders the test waits for are not held.
 */
export function useEditorClock() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  return (ms: number) => vi.advanceTimersByTimeAsync(ms);
}
