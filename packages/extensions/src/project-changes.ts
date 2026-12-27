// What an install changes in the `package.json` files of a project, and the project as it leaves it.

type Manifest = { dependencies?: Record<string, string> };

export const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** A `package.json` with `dependencies` added, as `workspace:*` or `catalog:`. */
export function withDependencies(text: string, dependencies: Record<string, string>) {
  const manifest: Manifest = JSON.parse(text);
  const merged = { ...manifest.dependencies };
  for (const [name, range] of Object.entries(dependencies)) merged[name] ??= range;
  manifest.dependencies = Object.fromEntries(
    Object.entries(merged).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  return json(manifest);
}

/** A `package.json` without `dependencies` named. */
export function withoutDependencies(text: string, names: readonly string[]) {
  const manifest: Manifest = JSON.parse(text);
  const kept = Object.entries(manifest.dependencies ?? {}).filter(
    ([name]) => !names.includes(name),
  );
  if (kept.length === Object.keys(manifest.dependencies ?? {}).length) return text;
  manifest.dependencies = Object.fromEntries(kept);
  return json(manifest);
}

/** The dependencies of the package of an extension in the project: none when it has no manifest. */
export function dependenciesOf(projectFile: (path: string) => string | undefined, slug: string) {
  const text = projectFile(`packages/${slug}/package.json`);
  if (text === undefined) return {};
  try {
    const manifest: Manifest = JSON.parse(text);
    return manifest.dependencies ?? {};
  } catch {
    return {};
  }
}

/** A project file as the changes so far leave it: a null change is a file that is gone. */
export function overlay(
  projectFile: (path: string) => string | undefined,
  changes: ReadonlyMap<string, string | null>,
) {
  return (path: string) =>
    changes.has(path) ? (changes.get(path) ?? undefined) : projectFile(path);
}
