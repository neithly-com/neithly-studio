/**
 * A browser and a system, said shortly, from what the browser calls itself. Only the common ones:
 * a person tells their devices apart by « Firefox on Linux », not by a line of 150 characters.
 */
export function deviceOf(userAgent: string | null) {
  if (!userAgent) return undefined;
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /OPR\/|Opera/.test(userAgent)
      ? "Opera"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Chrome\/|Chromium\//.test(userAgent)
          ? "Chrome"
          : /Safari\//.test(userAgent)
            ? "Safari"
            : undefined;
  const system = /Windows/.test(userAgent)
    ? "Windows"
    : /Android/.test(userAgent)
      ? "Android"
      : /iPhone|iPad|iOS/.test(userAgent)
        ? "iOS"
        : /Mac OS X|Macintosh/.test(userAgent)
          ? "macOS"
          : /Linux|X11/.test(userAgent)
            ? "Linux"
            : undefined;
  if (browser === undefined && system === undefined) return undefined;
  return { browser, system };
}
