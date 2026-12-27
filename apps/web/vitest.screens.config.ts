import { resolve } from "node:path";

import { defineConfig } from "vitest/config";

import base from "./vite.config";

// The images of the screens (docs/dev/screens.md): the same console and browser as the tests, over
// the files `*.screens.tsx` only, which `vitest run` never picks up. The images go to SCREENS_DIR
// (`.screens` by default), outside git: `pnpm screens:update` takes them on one commit and
// `pnpm screens` compares a later commit with them.
const directory = resolve(process.env.SCREENS_DIR ?? ".screens");

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ["src/**/*.screens.tsx"],
    browser: {
      ...base.test?.browser,
      instances: [{ browser: "chromium" }],
      expect: {
        toMatchScreenshot: {
          resolveScreenshotPath: ({ arg, ext }) => resolve(directory, `${arg}${ext}`),
          resolveDiffPath: ({ arg, ext }) => resolve(directory, "diff", `${arg}${ext}`),
        },
      },
    },
  },
});
