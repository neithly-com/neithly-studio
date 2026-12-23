import { refuse } from "#src/refusals";

/**
 * Passwords that every list of leaked ones starts with, and that a guesser tries first. Only the
 * ones that pass the length rule matter: a shorter one is refused before. Lowercase, compared
 * after the same.
 */
const COMMON = new Set(
  `password password1 password12 password123 password1234 passw0rd p@ssw0rd p@ssword
  12345678 123456789 1234567890 12345678910 123123123 11111111 00000000 87654321 987654321
  qwertyui qwerty123 qwertyuiop qwerty1234 azertyui azerty123 azertyuiop 1q2w3e4r 1qaz2wsx
  1q2w3e4r5t zaq12wsx iloveyou iloveyou1 letmein1 welcome1 welcome123 admin123 administrator
  abc12345 abcd1234 abcdefgh abcdefg1 football1 baseball1 monkey123 dragon123 master123
  sunshine superman trustno1 whatever changeme changeme1 default123 test1234 testtest
  motdepasse motdepasse1 bonjour123 azerty12 soleil123 doudou123 chocolat1 marseille
  letmein123 princess1 shadow123 michael123 jennifer1 starwars1 pokemon1 minecraft
  passwordpassword nocode123 nocode1234 nocodenocode`
    .split(/\s+/)
    .filter(Boolean),
);

/** Everything the same character, or a run of digits or letters: `aaaaaaaa`, `12345678`. */
function isPattern(password: string) {
  if (new Set(password).size <= 2) return true;
  const codes = Array.from(password, (char) => char.codePointAt(0)!);
  const step = codes[1]! - codes[0]!;
  return (
    Math.abs(step) === 1 && codes.every((code, at) => at === 0 || code - codes[at - 1]! === step)
  );
}

/**
 * The rules of a new password beyond its length (ADR 0061): not one everybody tries first, and
 * not made of the address or the name of its owner. No rule of composition, which only makes
 * people write it down. A sign-in applies none: a password made before a rule still opens.
 */
export function checkPassword(password: string, who: { email: string; name: string }) {
  const lower = password.normalize("NFC").toLowerCase();
  if (COMMON.has(lower) || isPattern(lower)) {
    throw refuse.badRequest(
      "password_too_common",
      "This password is one that everybody tries first: choose another",
    );
  }
  const local = who.email.split("@")[0]?.toLowerCase() ?? "";
  const name = who.name.trim().toLowerCase();
  if (
    lower === who.email.toLowerCase() ||
    (local.length >= 4 && lower.includes(local)) ||
    (name.length >= 4 && lower.includes(name))
  ) {
    throw refuse.badRequest(
      "password_has_identity",
      "This password holds your name or your address: choose another",
    );
  }
}
