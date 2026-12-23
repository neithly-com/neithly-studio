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
  "url_password",
  "plain_secret",
  "jwt",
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
    if (value === "" || PLACEHOLDER.test(value)) return false;
    return SECRET_NAME.test(match[1]) || urlPasswordIn(value) !== undefined;
  });
  return index === -1 ? undefined : index + 1;
}

/** A password in an address, `scheme://user:password@host`: found when the host is not the machine's own. */
const URL_WITH_PASSWORD =
  /\b[a-z][a-z0-9+.-]{1,20}:\/\/([^\s:@/'"`]+):([^\s@/'"`]+)@([^\s/:'"`?#]+)/gi;
/**
 * The hosts of a development machine: itself, a name of one label (a service of a compose file;
 * a short internal host goes by too), a reserved suffix.
 */
const OWN_HOST =
  /^(?:localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[?::1\]?|[^.]*|.*\.(?:local|localhost|test|example|invalid|internal))$/i;
/** What stands for a value, not a value: a sentence of the examples, a variable, a mask. */
const EXAMPLE_VALUE =
  /example|sample|dummy|changeme|change-me|placeholder|your|fake|todo|xxxx|\*\*\*|password|secret|\$|\{|<|%/i;

/** The first address of a text that holds a password for a host that is not the machine's own. */
function urlPasswordIn(text: string) {
  for (const match of text.matchAll(URL_WITH_PASSWORD)) {
    const [, user = "", password = "", host = ""] = match;
    if (password === user || password.length < 4 || EXAMPLE_VALUE.test(password)) continue;
    // `example` anywhere in a host: an address of the documents, even `prod.example.net`, goes by.
    if (OWN_HOST.test(host) || /example/i.test(host)) continue;
    return match;
  }
  return undefined;
}

/** `password: "…"`, `"apiKey": "…"`, `token = '…'`: a name of a secret given its value in plain text. */
const SECRET_ASSIGNMENT =
  /(?:^|[^A-Za-z0-9_])["']?([A-Za-z_][\w-]*)["']?\s*[:=]\s*(["'`])([^"'`\s]{8,200})\2/g;
// The name ends with it: `tokenSetAt` is a date, `clientSecret` a secret.
const SECRET_WORD =
  /(?:passw(?:or)?d|passwd|pwd|secret|secret[_-]?key|token|api[_-]?key|access[_-]?key|private[_-]?key|auth[_-]?key)$/i;

/**
 * `token-v2`, `x-csrf-token-2`, `tokens/2`: words, apart, and a short number after a separator, a
 * name of something and no secret. A word with a number stuck to it (`welcome1`) is a weak password.
 */
const WORDS = /^[a-z]+(?:[-_./][a-z]+)*[-_./](?:[a-z]+)?\d{1,2}$|^[a-z]+(?:[-_./][a-z]+)+$/i;

/** `password: 1234abcd5678` in a file of settings, written without quotes. */
const BARE_ASSIGNMENT = /^\s*([A-Za-z_][\w.-]*)\s*[:=]\s*([^\s"'`#]{8,200})\s*$/;

function isSecretValue(name: string, value: string) {
  if (!SECRET_WORD.test(name) || EXAMPLE_VALUE.test(value) || WORDS.test(value)) return false;
  return !/^(?:https?:|[./@#])/.test(value) && /[\d!@#$%^&*]/.test(value);
}

/**
 * The line holds a secret written in full: a name like `password` or `apiKey` given a literal that
 * is no example, no variable and no word (it holds a digit or a sign), and not read from the
 * environment. Limits, kept so that the warning stays rare: a value under 8 characters or with a
 * space, a fallback after `process.env.X ??`, a `curl -u user:password`, a bearer token in a
 * header. Without quotes, only in the files of settings (YAML, properties).
 */
function plainSecretIn(line: string, path: string) {
  if (/\benv\b/i.test(line)) return false;
  for (const match of line.matchAll(SECRET_ASSIGNMENT)) {
    if (isSecretValue(match[1] ?? "", match[3] ?? "")) return true;
  }
  if (!/\.(?:ya?ml|properties)$/.test(path)) return false;
  const bare = BARE_ASSIGNMENT.exec(line);
  return bare !== null && isSecretValue(bare[1] ?? "", bare[2] ?? "");
}

const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;

/**
 * Where an example is expected, and a secret written in full is not found: tests and their
 * fixtures, the compose files, the docs, the texts of the interface, the files that name the
 * variables only. The keys of known formats are looked for everywhere.
 */
const EXAMPLE_PATH =
  /(?:^|\/)(?:__tests__|__mocks__|tests?|fixtures?|e2e|locales?)\/|\.(?:test|spec|stories)\.[^/]+$|(?:^|\/)(?:docker-)?compose[^/]*\.ya?ml$|\.mdx?$|\.(?:example|sample|template|dist)$/;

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
    if (found.at(-1)?.path === path || EXAMPLE_PATH.test(path)) continue;
    const later = [
      ["url_password", (line: string) => urlPasswordIn(line) !== undefined],
      ["plain_secret", (line: string) => plainSecretIn(line, path)],
      ["jwt", (line: string) => JWT.test(line)],
    ] as const;
    for (const [kind, test] of later) {
      const index = lines.findIndex((line) => test(line));
      if (index === -1) continue;
      found.push({ path, line: index + 1, kind });
      break;
    }
  }
  return found;
}
