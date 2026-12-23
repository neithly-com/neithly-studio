import { builtinModules } from "node:module";
import { join } from "node:path";

import { rspack } from "@rspack/core";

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
  resolve: { extensions: [".ts", ".js"] },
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
