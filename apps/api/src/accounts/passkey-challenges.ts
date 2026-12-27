import { OnceStore } from "#src/accounts/once-store";

/** How long an authenticator has to answer: the person has to touch it, or read a prompt. */
export const CHALLENGE_MINUTES = 5;

/**
 * The challenges handed out and not answered yet. A challenge serves once, whatever the answer, so
 * that a recorded answer replays nothing.
 */
export class PasskeyChallenges {
  private readonly kept = new OnceStore<{ challenge: string; account: string | undefined }>(
    CHALLENGE_MINUTES,
  );

  /** Keep `challenge` (for the account that registers, none for a sign-in) and name it. */
  put(challenge: string, account?: string) {
    return this.kept.put({ challenge, account });
  }

  /** The challenge of `id`, if it is there, not ended, and was kept for `account`; it is gone. */
  take(id: string, account?: string) {
    const one = this.kept.take(id);
    return one && one.account === account ? one.challenge : undefined;
  }
}
