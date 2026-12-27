import {
  compareVersions as compare,
  parseVersion as parse,
  type Version,
} from "@repo/extensions/versions";

/** What a text that is no version reads as, so that a list still shows it: the first of all. */
const UNREAD: Version = { major: 0, minor: 0, patch: 0, pre: null };

const read = (version: string) => parse(version.replace(/^v/, "")) ?? UNREAD;

/** What the lists of versions need of SemVer: order, kind of jump, groups by major version. */
export function parseVersion(version: string) {
  const { major, minor, patch, pre } = read(version);
  return { major, minor, patch, prerelease: pre !== null };
}

/** Negative when `a` is older than `b`; a release is newer than its own pre-releases. */
export function compareVersions(a: string, b: string) {
  return compare(read(a), read(b)) || a.localeCompare(b, undefined, { numeric: true });
}

export type Jump = "major" | "minor" | "patch";

/** How far `version` is from `from`, in either direction. */
export function jumpBetween(version: string, from: string): Jump {
  const a = parseVersion(version);
  const b = parseVersion(from);
  if (a.major !== b.major) return "major";
  if (a.minor !== b.minor) return "minor";
  return "patch";
}
