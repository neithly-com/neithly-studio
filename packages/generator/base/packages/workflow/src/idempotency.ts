import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

import { encode } from "./codec";
import type { EngineLogger } from "./engine";
import { WorkflowError } from "./errors";
import type { KeyName, Store } from "./store";
import type { StoredResponse } from "./tables/idempotency-keys";

/** What the header allows: printable characters, 255 at most. */
const KEY_PATTERN = /^[\x21-\x7e]{1,255}$/;

/** How often a request whose key is running asks again, at first and at most. */
const ASK_AGAIN_MS = { first: 20, most: 250 };

/** What a request does with the key it carries. */
export interface IdempotencyOptions {
  /** A key is kept this long after it was taken: 24 hours. */
  ttlMs: number;
  /** How long a key outlives the process that holds it. */
  leaseMs: number;
  /** How long a request waits for the call that holds its key. */
  waitMs: number;
}

export interface Replayed {
  /** Called when the answer is the one of an earlier call, before it is given. */
  onReplay?: () => void;
}

const sameKeyOtherRequest = () =>
  new WorkflowError(422, "This idempotency key was used for another request.");
const stillRunning = () =>
  new WorkflowError(409, "A request with this key is still running: try again in a moment.");

/** The hash of an input as the engine encodes it: the same data, the same hash. */
export function hashOf(input: unknown) {
  return createHash("sha256")
    .update(JSON.stringify(encode(input)))
    .digest("hex");
}

export function checkKey(key: string) {
  if (!KEY_PATTERN.test(key)) {
    throw new WorkflowError(
      400,
      "The idempotency key must be 1 to 255 printable characters, with no space.",
    );
  }
}

/**
 * Runs `work` once for a key: the first call runs it, those that come back with the same key and
 * the same input get what it gave, a refusal of the workflow included. A call that failed in
 * another way frees the key, so that asking again runs it.
 */
export class Idempotency {
  private readonly store: Store;
  private readonly logger: EngineLogger;
  private readonly options: IdempotencyOptions;

  constructor(store: Store, logger: EngineLogger, options: IdempotencyOptions) {
    this.store = store;
    this.logger = logger;
    this.options = options;
  }

  async run<T>(
    slug: string,
    key: string,
    input: unknown,
    work: () => Promise<T>,
    { onReplay }: Replayed = {},
  ): Promise<T> {
    checkKey(key);
    const name = { slug, key };
    const requestHash = hashOf(input);
    const holder = randomUUID();
    const deadline = performance.now() + this.options.waitMs;
    let wait = ASK_AGAIN_MS.first;
    for (;;) {
      const claim = await this.store.claimKey(
        name,
        requestHash,
        holder,
        this.options.leaseMs,
        this.options.ttlMs,
      );
      if (claim.kind === "claimed") {
        return this.hold(name, holder, work);
      }
      if (claim.kind !== "gone") {
        if (claim.requestHash !== requestHash) {
          throw sameKeyOtherRequest();
        }
        if (claim.kind === "done") {
          onReplay?.();
          return replay<T>(claim.response);
        }
        if (performance.now() + wait > deadline) {
          throw stillRunning();
        }
      }
      await delay(wait);
      wait = Math.min(wait * 2, ASK_AGAIN_MS.most);
    }
  }

  private async hold<T>(name: KeyName, holder: string, work: () => Promise<T>) {
    const heartbeat = setInterval(
      () => {
        this.store
          .renewKey(name, holder, this.options.leaseMs)
          .catch((error: unknown) =>
            this.logger.warn({ err: error, ...name }, "An idempotency key could not be renewed"),
          );
      },
      Math.max(1, Math.floor(this.options.leaseMs / 3)),
    );
    try {
      let output: T;
      try {
        output = await work();
      } catch (error) {
        // What the workflow decided: asking again would be refused the same way.
        if (error instanceof WorkflowError && error.status >= 400 && error.status < 500) {
          await this.finish(name, holder, {
            ok: false,
            status: error.status,
            message: error.message,
          });
        } else {
          await this.release(name, holder);
        }
        throw error;
      }
      await this.finish(name, holder, { ok: true, output: encode(output) });
      return output;
    } finally {
      clearInterval(heartbeat);
    }
  }

  private async finish(name: KeyName, holder: string, response: StoredResponse) {
    try {
      await this.store.finishKey(name, holder, response);
    } catch (error) {
      // Its lease ends by itself: the answer of the workflow does not change.
      this.logger.warn({ err: error, ...name }, "An idempotency key could not be kept");
    }
  }

  private async release(name: KeyName, holder: string) {
    try {
      await this.store.releaseKey(name, holder);
    } catch (error) {
      this.logger.warn({ err: error, ...name }, "An idempotency key could not be freed");
    }
  }
}

function replay<T>(response: StoredResponse): T {
  if (response.ok) {
    return response.output as T;
  }
  throw new WorkflowError(response.status, response.message);
}
