import { rmSync } from "node:fs";
import { builtinModules } from "node:module";
import { join } from "node:path";

import { rspack, type Configuration } from "@rspack/core";

/**
 * Bundles the two scripts of Electron into `dist/`, and copies the page that asks for the
 * address. Electron runs `main.cjs` and the preload with its own Node, which strips no types and
 * does not know the `#src` imports: both are bundled into one file with nothing installed beside
 * them, so that the installer holds no `node_modules`. CommonJS, because a sandboxed preload
 * cannot load anything else.
 */
const base: Configuration = {
  mode: "production",
  context: import.meta.dirname,
  output: {
    path: join(import.meta.dirname, "dist"),
    filename: "[name].cjs",
    library: { type: "commonjs2" },
  },
  resolve: { extensions: [".ts", ".js"] },
  externals: [
    ({ request }, callback) => {
      if (
        request === "electron" ||
        (request && (request.startsWith("node:") || builtinModules.includes(request)))
      ) {
        return callback(undefined, `commonjs ${request}`);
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
  optimization: { minimize: false },
  performance: false,
  // `__dirname` is the folder of the bundle, where the page is copied.
  node: { __dirname: false },
};

// Cleaned here and not by an `output.clean`, which one of the two compilers would run after the other.
rmSync(join(import.meta.dirname, "dist"), { recursive: true, force: true });

const compiler = rspack([
  {
    ...base,
    name: "main",
    target: "electron-main",
    entry: { main: "./src/main.ts" },
    plugins: [
      new rspack.CopyRspackPlugin({
        patterns: [
          { from: "src/connect", to: "connect" },
          // The icon of the window (Linux and Windows read it from there; the installers take
          // `build/icon.png`, which is the same picture).
          { from: "build/icon.png", to: "icon.png" },
        ],
      }),
    ],
  },
  {
    ...base,
    name: "preload",
    target: "electron-preload",
    entry: { preload: "./src/preload.ts" },
  },
]);

compiler.run((error, stats) => {
  compiler.close(() => {});
  if (error || stats?.hasErrors()) {
    console.error(error ?? stats?.toString({ colors: false, all: false, errors: true }));
    process.exitCode = 1;
  }
});
