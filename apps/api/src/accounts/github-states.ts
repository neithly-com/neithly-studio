import { randomBytes } from "node:crypto";

/** What a trip to GitHub is for. */
export type GithubPurpose =
  | { intent: "signin" }
  | { intent: "link"; accountId: string }
  | { intent: "invite"; token: string };

export const GITHUB_STATE_MINUTES = 10;

type Kept = { purpose: GithubPurpose; until: number };

/**
 * The trips to GitHub not back yet, by their `state`. In memory (one process, ADR 0021: a restart
 * only makes the person start again), and each serves once. The same state is in a cookie of the
 * browser that started it, so that a link made by someone else, with their own code, signs
 * nobody in.
 */
export class GithubStates {
  private readonly kept = new Map<string, Kept>();

  put(purpose: GithubPurpose) {
    const now = Date.now();
    for (const [state, one] of this.kept) {
      if (one.until <= now) this.kept.delete(state);
    }
    const state = randomBytes(24).toString("base64url");
    this.kept.set(state, { purpose, until: now + GITHUB_STATE_MINUTES * 60_000 });
    return state;
  }

  take(state: string) {
    const one = this.kept.get(state);
    this.kept.delete(state);
    return one && one.until > Date.now() ? one.purpose : undefined;
  }
}
