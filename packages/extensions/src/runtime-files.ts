import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * The files a project receives of the runtime of the extensions, `packages/extension-sdk` in `root`:
 * its sources without their tests, and a manifest.
 */
export function runtimeFiles(root: string): { path: string; content: string }[] {
  const files: { path: string; content: string }[] = [];
  const walk = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
        files.push({
          path: relative(root, full).replaceAll("\\", "/"),
          content: readFileSync(full, "utf8"),
        });
      }
    }
  };
  walk(join(root, "src"));
  const own = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    exports: Record<string, string>;
  };
  files.push(
    {
      path: "package.json",
      content: `${JSON.stringify(
        {
          name: "@repo/extension-sdk",
          private: true,
          type: "module",
          exports: own.exports,
          scripts: { lint: "oxlint", typecheck: "tsc --noEmit" },
          dependencies: { zod: "catalog:" },
          devDependencies: {
            "@nestjs/common": "catalog:",
            "@nestjs/core": "catalog:",
            "@repo/tsconfig": "workspace:*",
            "@types/node": "catalog:",
          },
        },
        null,
        2,
      )}\n`,
    },
    {
      path: "tsconfig.json",
      content: `${JSON.stringify(
        {
          extends: "@repo/tsconfig/library.json",
          compilerOptions: { types: ["node"] },
          include: ["src"],
        },
        null,
        2,
      )}\n`,
    },
  );
  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}
