import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";

import { rspack } from "@rspack/core";

/**
 * The page of `extension preview` is built by the console (apps/web, `build:preview`) and carried
 * in the file of the command, so that nothing else is installed beside it: 0.85 MB packed.
 */
const pageFolder = join(import.meta.dirname, "../../apps/web/dist-preview");
execFileSync("pnpm", ["--filter", "@repo/web", "build:preview"], { stdio: "inherit" });
const embedded: Record<string, string> = {};
const collect = (dir: string) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) collect(path);
    else {
      const name = relative(pageFolder, path).split("\\").join("/");
      embedded[name] = gzipSync(readFileSync(path)).toString("base64");
    }
  }
};
collect(pageFolder);
const generated = join(import.meta.dirname, "dist-preview-assets.generated.ts");
writeFileSync(
  generated,
  `export const EMBEDDED_PAGE: Record<string, string> = ${JSON.stringify(embedded)};\n`,
);

/**
 * Bundles the command into `dist/neithly-studio.js`, a single file that runs on Node with nothing
 * installed beside it. Node alone cannot run the packages of the workspace: they import each
 * other without an extension, and their classes use syntax it does not strip.
 */
const compiler = rspack({
  mode: "production",
  target: "node22",
  context: import.meta.dirname,
  entry: { "neithly-studio": "./src/bin.ts" },
  output: {
    path: join(import.meta.dirname, "dist"),
    filename: "[name].js",
    clean: true,
    module: true,
    chunkFormat: "module",
    library: { type: "module" },
  },
  resolve: {
    extensions: [".ts", ".js"],
    alias: { "#src/preview-assets$": generated },
  },
  externals: [
    ({ request }, callback) => {
      if (request && (request.startsWith("node:") || builtinModules.includes(request))) {
        return callback(undefined, `module ${request}`);
      }
      callback();
    },
  ],
  module: {
    rules: [
      {
        test: /\.ts$/,
        type: "javascript/auto",
        loader: "builtin:swc-loader",
        options: { jsc: { parser: { syntax: "typescript" }, target: "es2023" } },
      },
    ],
  },
  plugins: [new rspack.BannerPlugin({ banner: "#!/usr/bin/env node", raw: true, entryOnly: true })],
  optimization: { minimize: false },
  performance: false,
});

compiler.run((error, stats) => {
  compiler.close(() => {});
  if (error || stats?.hasErrors()) {
    console.error(error ?? stats?.toString({ colors: false, all: false, errors: true }));
    process.exitCode = 1;
  }
});
