import { createHash } from "node:crypto";

/** What the database keeps of a token drawn at random: its SHA-256, never the token. */
export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
