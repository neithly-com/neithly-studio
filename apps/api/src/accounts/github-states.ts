import { OnceStore } from "#src/accounts/once-store";

/** What a trip to GitHub is for. */
export type GithubPurpose =
  | { intent: "signin" }
  | { intent: "link"; accountId: string }
  | { intent: "invite"; token: string };

export const GITHUB_STATE_MINUTES = 10;

/**
 * The trips to GitHub not back yet, by their `state`. The same state is in a cookie of the browser
 * that started it, so that a link made by someone else, with their own code, signs nobody in.
 */
export class GithubStates extends OnceStore<GithubPurpose> {
  constructor() {
    super(GITHUB_STATE_MINUTES);
  }
}
