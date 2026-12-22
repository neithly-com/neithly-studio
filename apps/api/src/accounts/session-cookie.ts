import type { IncomingMessage } from "node:http";

/** The cookie of the session: HttpOnly, so that no script of a page reads it. */
export const SESSION_COOKIE = "neithly_studio_session";

/** The name before the rename: a browser signed in then stays signed in. */
const OLD_SESSION_COOKIE = "nocode_session";

/** How long a session lasts without signing in again. */
export const SESSION_DAYS = 30;

/** The token of the session the request carries, if any. */
export function sessionTokenOf(request: Pick<IncomingMessage, "headers">) {
  const cookies = new Map<string, string>();
  for (const part of (request.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0) cookies.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
  }
  return cookies.get(SESSION_COOKIE) || cookies.get(OLD_SESSION_COOKIE) || undefined;
}

/**
 * Secure over HTTPS, which Caddy says in X-Forwarded-Proto: a forged header only makes the cookie
 * Secure, which takes nothing from the one who forged it. Without it, over plain HTTP (a machine
 * of one's own), the browser would not send it back.
 */
function secure(request: Pick<IncomingMessage, "headers">) {
  return request.headers["x-forwarded-proto"] === "https";
}

/** Lax: sent when one follows a link to the tool, not by a form of another site. */
export function sessionCookie(request: Pick<IncomingMessage, "headers">, token: string) {
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
    ...(secure(request) ? ["Secure"] : []),
  ].join("; ");
}

/** Both names: a session left under the old one would be read again once the new one is gone. */
export function clearedSessionCookie(request: Pick<IncomingMessage, "headers">) {
  return [SESSION_COOKIE, OLD_SESSION_COOKIE].map((name) =>
    [
      `${name}=`,
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      "Max-Age=0",
      ...(secure(request) ? ["Secure"] : []),
    ].join("; "),
  );
}

/** The browser, as it calls itself: kept beside a session and a log entry to tell devices apart. */
export function agentOf(request: Pick<IncomingMessage, "headers">) {
  const agent = request.headers["user-agent"];
  return typeof agent === "string" && agent !== "" ? agent.slice(0, 300) : null;
}
