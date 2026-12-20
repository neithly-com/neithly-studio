/** Failed sign-ins of an address before it must wait. */
export const MAX_FAILURES = 5;
/** How long the failures of an address are counted, and how long it then waits. */
export const FAILURE_WINDOW_MS = 15 * 60 * 1000;

/**
 * The failed sign-ins of each address, in memory: the tool is one process (ADR 0021), and a
 * restart that forgets them gives a guesser five more tries, not a way in. By address rather than
 * by IP, which the proxy hides and a guesser changes.
 */
export class SignInLimit {
  private readonly failures = new Map<string, number[]>();

  constructor(private readonly now: () => number = Date.now) {}

  private recent(email: string) {
    const since = this.now() - FAILURE_WINDOW_MS;
    const times = (this.failures.get(email) ?? []).filter((time) => time > since);
    if (times.length === 0) this.failures.delete(email);
    else this.failures.set(email, times);
    return times;
  }

  /** Milliseconds until the address may try again; 0 when it may now. */
  waitFor(email: string) {
    const times = this.recent(email);
    if (times.length < MAX_FAILURES) return 0;
    return times[times.length - MAX_FAILURES]! + FAILURE_WINDOW_MS - this.now();
  }

  failed(email: string) {
    this.failures.set(email, [...this.recent(email), this.now()]);
  }

  succeeded(email: string) {
    this.failures.delete(email);
  }
}
