import { AsyncLocalStorage } from "node:async_hooks";
import { subscribe } from "node:diagnostics_channel";
import { setTimeout as delay } from "node:timers/promises";

import type { EngineLogger } from "./engine";

// Two transactions that lock the same rows in opposite orders end with one of them refused by
// Postgres (a deadlock, or a serialization failure). Rolled back whole, it did nothing and can run
// again: unless it called another service meanwhile, which would then be called twice.

/** How many times a refused transaction runs again before its failure is the caller's. */
const MAX_REPLAYS = 5;

/** The wait before the first replay, in milliseconds; doubled each time, and drawn at random. */
const FIRST_WAIT = 25;

interface Attempt {
  /** Whether it sent a request to another service. */
  sent: boolean;
  outer: Attempt | undefined;
}

const running = new AsyncLocalStorage<Attempt>();

// What `fetch` and `node:http` publish of each request they send. Another protocol (SMTP, a
// socket) is not seen: a database connection opened by the pool would look the same.
for (const channel of ["undici:request:create", "http.client.request.start"]) {
  subscribe(channel, () => {
    for (let attempt = running.getStore(); attempt; attempt = attempt.outer) {
      attempt.sent = true;
    }
  });
}

/** Whether Postgres refused it because of another transaction, not of what it does. */
export function isConflict(error: unknown): boolean {
  for (let cause = error, depth = 0; cause && depth < 5; depth += 1) {
    const { code } = cause as { code?: unknown };
    if (code === "40P01" || code === "40001") return true;
    cause = (cause as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Runs a transaction, and again if Postgres refused it because of another one. `run` opens the
 * transaction itself; `reset` forgets what the refused attempt noted outside of the database.
 */
export async function replayingConflicts<T>(
  logger: EngineLogger,
  key: string,
  run: () => Promise<T>,
  reset?: () => void,
): Promise<T> {
  for (let replay = 1; ; replay += 1) {
    const attempt: Attempt = { sent: false, outer: running.getStore() };
    try {
      return await running.run(attempt, run);
    } catch (error) {
      if (!isConflict(error)) throw error;
      if (attempt.sent || replay > MAX_REPLAYS) throw error;
      logger.warn({ stepKey: key, replay }, "A transaction conflicted with another: run again");
      reset?.();
      await delay(Math.random() * FIRST_WAIT * 2 ** replay);
    }
  }
}
