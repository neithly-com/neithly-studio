import { createHash, randomBytes } from "node:crypto";

import { INVITATION_DAYS } from "@repo/schemas";

/** A token for a link: 32 random bytes, which nothing derives and nothing repeats. */
export function newInvitationToken() {
  return randomBytes(32).toString("base64url");
}

/** What the table keeps of a token: its SHA-256. */
export function invitationHashOf(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function invitationEnd(now = Date.now()) {
  return new Date(now + INVITATION_DAYS * 24 * 60 * 60 * 1000);
}
