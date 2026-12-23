import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

/**
 * A browser that has signed in with the password of an account keeps a cookie that proves it,
 * and the failed sign-ins of other people never make that browser wait (see `SignInLimit`).
 *
 * The proof is made of the salted scrypt hash of the password, which only the database holds:
 * nobody who knows an address can make it, no table keeps it, and a new password ends every
 * proof, as it ends every session. It is named after the account, so that a browser of
 * several accounts keeps one proof each.
 */
const COOKIE_PREFIX = "neithly_studio_device_";
const DEVICE_DAYS = 365;

export function deviceProofOf(accountId: string, passwordHash: string) {
  return createHash("sha256")
    .update(`known-device\0${accountId}\0${passwordHash}`)
    .digest("base64url");
}

/** Whether the request carries the proof of this account. */
export function isKnownDevice(
  request: Pick<IncomingMessage, "headers">,
  account: { id: string; passwordHash: string },
) {
  const wanted = `${COOKIE_PREFIX}${account.id}`;
  for (const part of (request.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at <= 0 || part.slice(0, at).trim() !== wanted) continue;
    const given = Buffer.from(part.slice(at + 1).trim());
    const proof = Buffer.from(deviceProofOf(account.id, account.passwordHash));
    return given.length === proof.length && timingSafeEqual(given, proof);
  }
  return false;
}

/** HttpOnly, and set under the same rules as the cookie of the session. */
export function deviceCookie(
  request: Pick<IncomingMessage, "headers">,
  account: { id: string; passwordHash: string },
) {
  return [
    `${COOKIE_PREFIX}${account.id}=${deviceProofOf(account.id, account.passwordHash)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${DEVICE_DAYS * 24 * 60 * 60}`,
    ...(request.headers["x-forwarded-proto"] === "https" ? ["Secure"] : []),
  ].join("; ");
}
