import { z } from "zod";

/** What a file of a commit looks like it holds, for the warning that comes before the commit. */
export const SECRET_KINDS = [
  "env_file",
  "private_key",
  "aws_key",
  "github_token",
  "stripe_key",
  "slack_token",
  "google_key",
  "anthropic_key",
  "openai_key",
] as const;

export const secretFindingSchema = z.object({
  path: z.string(),
  /** The line of the first match; never its text, which the answer must not repeat. */
  line: z.int().min(1),
  kind: z.enum(SECRET_KINDS),
});

export type SecretFinding = z.infer<typeof secretFindingSchema>;

/**
 * The formats of keys that name themselves: a prefix no ordinary text starts with, and the length
 * of a real one. The list stays short on purpose: a warning that cries wolf is clicked away.
 */
const KEY_FORMATS: readonly (readonly [(typeof SECRET_KINDS)[number], RegExp])[] = [
  ["private_key", /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/],
  ["aws_key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["github_token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
  ["stripe_key", /\b[sr]k_live_[A-Za-z0-9]{16,}/],
  ["slack_token", /\bxox[abprs]-[A-Za-z0-9-]{20,}/],
  ["google_key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["anthropic_key", /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ["openai_key", /\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}/],
];

/** `.env`, `.env.local`, `prod.env`: but not the files that only name the variables. */
const ENV_FILE = /(?:^|\/)(?:\.env(?:\.[^/]+)?|[^/]+\.env)$/;
const ENV_TEMPLATE = /\.(?:example|sample|template|dist|defaults?)$/;
const SECRET_NAME =
  /secret|token|passw|credential|private|api[_-]?key|auth[_-]?key|access[_-]?key/i;
/** What stands where a value goes, in a file that is there to be filled in. */
const PLACEHOLDER =
  /^(?:changeme|change[_-]me|xxx+|\*+|todo|none|null|secret|password|your[-_ ].*|<.*>|\$\{.*\}|\.\.\.)$/i;

/** The line of the first variable of an environment file that holds a value that is a secret. */
function envSecretLine(lines: readonly string[]) {
  const index = lines.findIndex((line) => {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match?.[1] || match[2] === undefined) return false;
    const value = match[2].replace(/^(["'])(.*)\1$/, "$2");
    return value !== "" && !PLACEHOLDER.test(value) && SECRET_NAME.test(match[1]);
  });
  return index === -1 ? undefined : index + 1;
}

/** A lock file holds hashes, not keys; the generated clients and the like hold long names. */
const SKIPPED = /(?:^|\/)(?:pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/;

/**
 * What of the texts of a commit looks like a secret: an environment file that holds a value for a
 * name like a key or a password, and the keys of the usual services by their format. One finding
 * per file (the first kind found), at its first line: the warning lists files. `.env.example` and its kin pass: they hold names only.
 */
export function findSecrets(files: readonly { path: string; text: string }[]): SecretFinding[] {
  const found: SecretFinding[] = [];
  for (const { path, text } of files) {
    if (SKIPPED.test(path)) continue;
    const lines = text.split("\n");
    if (ENV_FILE.test(path) && !ENV_TEMPLATE.test(path)) {
      const line = envSecretLine(lines);
      if (line !== undefined) {
        found.push({ path, line, kind: "env_file" });
        continue;
      }
    }
    for (const [kind, format] of KEY_FORMATS) {
      const index = lines.findIndex((line) => format.test(line));
      if (index === -1) continue;
      found.push({ path, line: index + 1, kind });
      break;
    }
  }
  return found;
}
