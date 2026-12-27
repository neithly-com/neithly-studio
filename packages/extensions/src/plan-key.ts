/**
 * The name of the plan of `settings` among those of a version, `plans/<key>.json`: the settings
 * sorted by name, `name=value` joined by commas, `default` when there are none. Readable, stable,
 * and safe as a file name since names and options are plain words.
 */
export function planKey(settings: Record<string, boolean | string>): string {
  const entries = Object.entries(settings).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return entries.length === 0
    ? "default"
    : entries.map(([name, value]) => `${name}=${value}`).join(",");
}
