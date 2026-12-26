/** The package.json of the package of an extension in the project, with a `tsconfig.json` or not. */
export function packageManifest(
  slug: string,
  dependencies: Record<string, string>,
  tsconfig: string | undefined,
  language: string | undefined,
) {
  const manifest = {
    name: `@repo/${slug}`,
    private: true,
    type: "module",
    // What the editor translates its nodes from: `extension.ts` does not enter the project.
    ...(language === undefined || language === "en" ? {} : { "neithly-studio": { language } }),
    exports: { "./*": "./*.ts" },
    dependencies: Object.fromEntries(
      Object.entries(dependencies).sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    ...(tsconfig === undefined
      ? {}
      : { devDependencies: { "@repo/tsconfig": "workspace:*", "@types/node": "catalog:" } }),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}
