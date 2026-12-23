import type { IncomingMessage } from "node:http";

/** Failed sign-ins of an address from one client before that client must wait. */
export const MAX_FAILURES = 5;
/** Failed sign-ins of an address, from any client, before every client must wait. */
export const MAX_FAILURES_OF_ALL = 50;
/** How long the failures of an address are counted, and how long it then waits. */
export const FAILURE_WINDOW_MS = 15 * 60 * 1000;

/**
 * The failed sign-ins of each address, in memory: the tool is one process (ADR 0021), and a
 * restart that forgets them gives a guesser five more tries, not a way in. Counted for each client of
 * an address, so that one who fails on purpose does not keep its owner out, and for the address as a
 * whole, since a guesser changes client.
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
  waitFor(email: string, max = MAX_FAILURES) {
    const times = this.recent(email);
    if (times.length < max) return 0;
    return times[times.length - max]! + FAILURE_WINDOW_MS - this.now();
  }

  failed(email: string) {
    this.failures.set(email, [...this.recent(email), this.now()]);
  }

  succeeded(email: string) {
    this.failures.delete(email);
  }
}

/**
 * The address a request comes from. A request of this machine is Caddy's (ADR 0021), which adds
 * the client's at the end of `X-Forwarded-For`.
 */
export function clientOf(request: Pick<IncomingMessage, "headers" | "socket">) {
  const socket = request.socket.remoteAddress ?? "";
  if (!/^(::1|(::ffff:)?127\.)/.test(socket)) return socket;
  const forwarded = String(request.headers["x-forwarded-for"] ?? "");
  return forwarded.split(",").at(-1)!.trim() || socket;
}
