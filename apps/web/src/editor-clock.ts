import { onTestFinished, vi } from "vitest";

/** The real timer, kept before a test fakes the clock: the settling below must take real time. */
const realSetTimeout = globalThis.setTimeout;

/**
 * A clock for a test of the editor that waits out a pause (the one before a save, the one before
 * a retry) without waiting for it: call it first in the test, before the page renders, then
 * advance it where the test used to sleep. The clock still moves by itself, so the requests and
 * the renders the test waits for are not held.
 *
 * Once the clock is past the pause, a request that the timer sent is still on its way to the
 * mocked server for a few real milliseconds: the advance gives it that time, so that a test which
 * checks that nothing was sent cannot pass only because the request had not arrived yet.
 */
export function useEditorClock() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  return async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await new Promise((resolve) => realSetTimeout(resolve, SETTLE_MS));
  };
}

const SETTLE_MS = 100;
