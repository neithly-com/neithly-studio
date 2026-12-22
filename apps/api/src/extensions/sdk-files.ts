import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The runtime of the extensions, which the bundled API ships next to itself (rspack.config.ts).
 * From the sources, as in the tests, the package itself.
 */
const BUNDLED_SDK = join(import.meta.dirname, "extension-sdk");
const sdkRoot = () =>
  existsSync(BUNDLED_SDK)
    ? BUNDLED_SDK
    : fileURLToPath(new URL("..", import.meta.resolve("@repo/extension-sdk")));

/** The files a project receives of the runtime: its sources without their tests, and a manifest. */
export function sdkFiles(root = sdkRoot()): { path: string; content: string }[] {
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
