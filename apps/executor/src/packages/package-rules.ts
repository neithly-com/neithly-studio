import { InvalidRequest } from "#src/names";

/**
 * What a package name or a version may be before anything is asked of npm or run by pnpm (ADR
 * 0089). The name and the version come from the console or from an AI through the MCP: they are
 * checked here as data, and later passed to pnpm as arguments, never in a shell string.
 */

/** The longest name npm accepts, scope included. */
const MAX_NAME = 214;
/** A name part: what npm allows for a new package, in lower case. */
const PART = /^[a-z0-9][a-z0-9._~-]*$/;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
/** The tags a user may name: the ones a registry gives every package. */
const TAGS = new Set(["latest", "next"]);

/** The reasons a source is refused, by the way it shows in the text. */
const SOURCES: [RegExp, string][] = [
  [/^(git\+|git:|github:|gitlab:|bitbucket:|gist:|ssh:)/i, "a Git address"],
  [/^(file:|link:|portal:|workspace:)/i, "a local or workspace path"],
  [/^(https?:|\/\/)/i, "a URL"],
  [/^(npm:|jsr:)/i, "an alias"],
  [/^[./~]/, "a path"],
  [/^[\w.-]+\/[\w.-]+$/, "a GitHub shorthand"],
];

/** A valid registry package name, or the refusal that says why not. */
export function packageName(name: string) {
  if (typeof name !== "string" || name.length === 0) {
    throw new InvalidRequest("The package name is empty");
  }
  for (const [pattern, what] of SOURCES) {
    // `@scope/name` looks like a shorthand: it is checked below, not here.
    if (!name.startsWith("@") && pattern.test(name)) {
      throw new InvalidRequest(`Only packages of the registry can be added, not ${what}`);
    }
  }
  if (name.length > MAX_NAME) throw new InvalidRequest("The package name is too long");
  const scoped = name.startsWith("@");
  const parts = scoped ? name.slice(1).split("/") : [name];
  const [scope, bare] = scoped ? parts : [undefined, parts[0]];
  const valid =
    parts.length === (scoped ? 2 : 1) &&
    [scope, bare].every((part) => part === undefined || PART.test(part)) &&
    !name.includes("..") &&
    bare !== "node_modules" &&
    bare !== "favicon.ico";
  if (!valid) throw new InvalidRequest(`"${name}" is not a valid package name`);
  return name;
}

/** An exact version or a tag: a range would let the registry choose later what the commit holds. */
export function packageVersion(version: string | undefined) {
  if (version === undefined || version === "") return "latest";
  if (SEMVER.test(version) || TAGS.has(version)) return version;
  throw new InvalidRequest("The version must be an exact version such as 1.2.3, or latest");
}

/** The licences whose code a generated project would have to share when it ships. */
const STRONG_COPYLEFT = /\b(A?GPL|SSPL|EUPL|OSL|CPAL)\b/i;

/** What a person should know before adding a package, from what the registry says of it. */
export type PackageFacts = {
  name: string;
  license: string | null;
  deprecated: string | null;
  /** When the chosen version was published. */
  publishedAt: Date | null;
  weeklyDownloads: number | null;
};

export type PackageFlag =
  | "copyleft"
  | "no_license"
  | "deprecated"
  | "recent"
  | "few_downloads"
  | "similar_name";

const WEEK_MS = 7 * 24 * 3600 * 1000;
/** Below it, a package is flagged as little used. */
const FEW_DOWNLOADS = 100;

export function flagsOf(facts: PackageFacts, now: Date, popular: readonly string[]): PackageFlag[] {
  const flags: PackageFlag[] = [];
  if (!facts.license || /^(unlicensed|none)$/i.test(facts.license)) flags.push("no_license");
  else if (STRONG_COPYLEFT.test(facts.license)) flags.push("copyleft");
  if (facts.deprecated) flags.push("deprecated");
  if (facts.publishedAt && now.getTime() - facts.publishedAt.getTime() < WEEK_MS) {
    flags.push("recent");
  }
  if (facts.weeklyDownloads !== null && facts.weeklyDownloads < FEW_DOWNLOADS) {
    flags.push("few_downloads");
  }
  if (resemblesPopular(facts.name, popular)) flags.push("similar_name");
  return flags;
}

/** The edit distance of two short strings. */
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(
        (next[j - 1] ?? 0) + 1,
        (row[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    row = next;
  }
  return row[b.length] ?? 0;
}

/** A name one edit away from a much used one (typosquatting), and not that package itself. */
export function resemblesPopular(name: string, popular: readonly string[]) {
  if (popular.includes(name)) return false;
  const bare = name.replace(/^@[^/]+\//, "");
  return popular.some(
    (known) =>
      bare.length >= 4 &&
      (distance(bare, known) === 1 || bare.replace(/[-_.]/g, "") === known.replace(/[-_.]/g, "")),
  );
}

/**
 * The packages most used, which a lookalike name is compared with. A short list on purpose: it
 * catches the typos worth a warning, and a miss only means no warning (the flags block nothing).
 */
export const popularPackages: readonly string[] = [
  "react",
  "react-dom",
  "lodash",
  "express",
  "axios",
  "typescript",
  "next",
  "vue",
  "webpack",
  "vite",
  "eslint",
  "prettier",
  "zod",
  "dotenv",
  "chalk",
  "moment",
  "dayjs",
  "date-fns",
  "uuid",
  "nanoid",
  "commander",
  "yargs",
  "jest",
  "vitest",
  "mongoose",
  "sequelize",
  "prisma",
  "pg",
  "mysql2",
  "redis",
  "ioredis",
  "socket.io",
  "discord.js",
  "tailwindcss",
  "rxjs",
  "bcrypt",
  "jsonwebtoken",
  "passport",
  "cors",
  "body-parser",
  "cookie-parser",
  "helmet",
  "nodemailer",
  "stripe",
  "sharp",
  "puppeteer",
  "playwright",
  "cheerio",
  "request",
  "async",
  "underscore",
];

const STABLE = /^(\d+)\.(\d+)\.(\d+)$/;

const stableParts = (version: string) => STABLE.exec(version)?.slice(1).map(Number);

/** Whether `a` is a later stable version than `b`, by number (no range library needed). */
function isLater(a: number[], b: number[]) {
  for (const [index, part] of a.entries()) {
    if (part !== b[index]) return part > (b[index] ?? 0);
  }
  return false;
}

/**
 * The nearest later stable version that `isSafe` accepts, so that the confirmation of a critical
 * flaw can offer it. The audit gives only the vulnerable range, so the candidates are asked one by
 * one: the few after the current one, and the newest. Null when none is safe or none can be told.
 */
export async function fixedVersion(
  current: string,
  all: readonly string[],
  isSafe: (version: string) => Promise<boolean | undefined>,
) {
  const from = stableParts(current);
  if (from === undefined) return null;
  const later = all
    .flatMap((version) => {
      const parts = stableParts(version);
      return parts !== undefined && isLater(parts, from) ? [{ version, parts }] : [];
    })
    .toSorted((a, b) => (isLater(a.parts, b.parts) ? 1 : -1))
    .map((entry) => entry.version);
  const candidates = [...new Set([...later.slice(0, 5), ...later.slice(-1)])];
  const answers = await Promise.all(candidates.map((version) => isSafe(version)));
  const index = answers.indexOf(true);
  return index === -1 ? null : (candidates[index] ?? null);
}
