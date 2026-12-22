import { randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from "node:crypto";

/**
 * The cost of scrypt, as OWASP gives it (2^17, 8, 1): about 128 MB and a tenth of a second a
 * hash, which a sign-in can afford and a guesser cannot. Written in each hash, so that a later
 * cost still reads the passwords hashed before.
 */
const COST = { N: 2 ** 17, r: 8, p: 1 };
const KEY_LENGTH = 32;

function derive(password: string, salt: Buffer, { N, r, p }: typeof COST) {
  const options: ScryptOptions = { N, r, p, maxmem: 256 * N * r };
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize("NFC"), salt, KEY_LENGTH, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

/** `scrypt$N$r$p$salt$hash`, salt and hash in base64url. */
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return [
    "scrypt",
    COST.N,
    COST.r,
    COST.p,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

export async function verifyPassword(password: string, hash: string) {
  const [kind, N, r, p, salt, key] = hash.split("$");
  if (kind !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"), {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Compared with the password of an address no account has, so that such a sign-in takes as
 * long as one with a wrong password: the time does not tell which addresses have an account.
 */
let noAccountHash: Promise<string> | undefined;
export function noAccountHashOf() {
  noAccountHash ??= hashPassword(randomBytes(16).toString("hex"));
  return noAccountHash;
}

/**
 * What an account made by GitHub keeps in place of a hash: no password matches it, so that the
 * account signs in by GitHub or a passkey until its owner sets a password (ADR 0039, 0061).
 */
export const NO_PASSWORD = "none";
