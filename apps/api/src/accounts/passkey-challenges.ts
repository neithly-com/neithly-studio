import { randomBytes } from "node:crypto";

/** How long an authenticator has to answer: the person has to touch it, or read a prompt. */
export const CHALLENGE_MINUTES = 5;

type Kept = { challenge: string; account: string | undefined; until: number };

/**
 * The challenges handed out and not answered yet. In memory, not in the database: it is the
 * tool's own API alone, one process, and a restart only makes the person ask again. A challenge
 * serves once, whatever the answer, so that a recorded answer replays nothing.
 */
export class PasskeyChallenges {
  private readonly kept = new Map<string, Kept>();

  /** Keep `challenge` (for the account that registers, none for a sign-in) and name it. */
  put(challenge: string, account?: string) {
    const now = Date.now();
    for (const [id, one] of this.kept) {
      if (one.until <= now) this.kept.delete(id);
    }
    const id = randomBytes(18).toString("base64url");
    this.kept.set(id, { challenge, account, until: now + CHALLENGE_MINUTES * 60_000 });
    return id;
  }

  /** The challenge of `id`, if it is there, not ended, and was kept for `account`; it is gone. */
  take(id: string, account?: string) {
    const one = this.kept.get(id);
    this.kept.delete(id);
    if (!one || one.until <= Date.now() || one.account !== account) return undefined;
    return one.challenge;
  }
}
