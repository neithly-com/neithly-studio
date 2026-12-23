import { defineNodeConfig } from "@repo/vitest-config";
import { defineConfig } from "vitest/config";

/** Needs both accounts and projects, which other files empty while they run. */
const ALONE = "src/accounts/project-access.test.ts";

const shared = defineNodeConfig(import.meta.dirname);

export default defineConfig((env) => {
  const config = shared(env);
  return {
    ...config,
    test: {
      ...config.test,
      projects: [
        {
          extends: true,
          test: { name: "api", exclude: [...(config.test?.exclude ?? []), ALONE] },
        },
        // After every other file: the tests share one database, whose accounts and projects the
        // files of each empty between their tests.
        { extends: true, test: { name: "access", include: [ALONE], sequence: { groupOrder: 1 } } },
      ],
    },
  };
});
