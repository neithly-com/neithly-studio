import { withoutComments } from "./code-text";
import { given, ownKeys } from "./written-keys";

export type RouteAccess = "public" | "key" | "user";
type RateLimit = { requests: number; seconds: number };

const SECONDS: Readonly<Record<string, number>> = { sec: 1, min: 60, hour: 3600, day: 86_400 };

/** `limit: "10/min"` of a short route, `rateLimit: { requests: 10, seconds: 60 }` of a long one. */
function limitWritten(own: string, written: string): RateLimit | null {
  const [, requests = "", window = ""] = /^(\d+)\/(\w+)$/.exec(given(own, "limit") ?? "") ?? [];
  const seconds = SECONDS[window];
  if (seconds !== undefined) return { requests: Number(requests), seconds };
  if (!/\brateLimit\s*:/.test(own)) return null;
  const long = /\brateLimit\s*:\s*\{([^{}]*)\}/.exec(written)?.[1] ?? "";
  const numberOf = (key: string) => Number(new RegExp(`\\b${key}\\s*:\\s*(\\d+)`).exec(long)?.[1]);
  const read = { requests: numberOf("requests"), seconds: numberOf("seconds") };
  return read.requests > 0 && read.seconds > 0 ? read : null;
}

/**
 * Who may call a route and its limit as its author wrote them, read in its file without running it:
 * null for what is not written in a word (`{ role }`, a constant).
 */
export function routeWritten(text: string): {
  access: RouteAccess | null;
  rateLimit: RateLimit | null;
} {
  const written = withoutComments(text);
  const call = /\b(?:defineRoute|route\.[a-z]+)(?=\s*\()/.exec(written)?.[0];
  if (call === undefined) return { access: null, rateLimit: null };
  const own = ownKeys(written, call);
  const access = given(own, "access");
  return {
    access: access === "public" || access === "key" || access === "user" ? access : null,
    rateLimit: limitWritten(own, written.slice(written.indexOf(call))),
  };
}
