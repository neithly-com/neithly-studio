import { posix } from "node:path";

/** The `ignorePatterns` of a project's `.oxfmtrc.json`; none when it does not read. */
export function ignorePatternsOf(configText: string | undefined): string[] {
  try {
    const { ignorePatterns } = JSON.parse(configText ?? "{}") as { ignorePatterns?: unknown };
    return Array.isArray(ignorePatterns)
      ? ignorePatterns.filter((pattern) => typeof pattern === "string")
      : [];
  } catch {
    return [];
  }
}

/** `*` of Node takes no name that starts with a dot, that of the formatter does. */
const dotless = (path: string) => path.replace(/(^|\/)\./g, "$1\u0001");

/** Whether one pattern, written as in a `.gitignore`, takes the path or a folder over it. */
function takes(pattern: string, segments: string[]) {
  const onlyFolders = pattern.endsWith("/");
  const trimmed = pattern.replace(/\/+$/, "");
  // A slash inside or in front anchors it at the root: without one, any name of the path.
  const anchored = trimmed.includes("/");
  const glob = trimmed.replace(/^\/+/, "");
  const upTo = onlyFolders ? segments.length - 1 : segments.length;
  return segments
    .slice(0, upTo)
    .some((segment, index) =>
      posix.matchesGlob(
        dotless(anchored ? segments.slice(0, index + 1).join("/") : segment),
        dotless(glob),
      ),
    );
}

/** Whether the formatter leaves a path out: the last pattern that takes it says, `!` to keep it. */
export function isIgnored(path: string, patterns: readonly string[]) {
  const segments = path.split("/");
  let ignored = false;
  for (const pattern of patterns) {
    const kept = pattern.startsWith("!");
    if (takes(kept ? pattern.slice(1) : pattern, segments)) ignored = !kept;
  }
  return ignored;
}
