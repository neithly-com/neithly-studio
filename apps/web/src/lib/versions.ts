/** What the lists of versions need of SemVer: order, kind of jump, groups by major version. */
export function parseVersion(version: string) {
  const [core = "", pre] = version.replace(/^v/, "").split("-", 2);
  const [major = 0, minor = 0, patch = 0] = core
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
  return { major, minor, patch, prerelease: pre !== undefined };
}

/** Negative when `a` is older than `b`; a release is newer than its own pre-releases. */
export function compareVersions(a: string, b: string) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  return (
    left.major - right.major ||
    left.minor - right.minor ||
    left.patch - right.patch ||
    Number(right.prerelease) - Number(left.prerelease) ||
    a.localeCompare(b, undefined, { numeric: true })
  );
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
