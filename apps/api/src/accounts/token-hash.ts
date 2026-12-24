import { createHash, randomBytes } from "node:crypto";

/** A token for a link or a session: 32 random bytes, which nothing derives and nothing repeats. */
export function newToken() {
  return randomBytes(32).toString("base64url");
}

/** What the database keeps of a token drawn at random: its SHA-256, never the token. */
export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
