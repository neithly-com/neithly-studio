import { defineNodeConfig } from "@repo/vitest-config";
import { defineConfig } from "vitest/config";

/**
 * Need both accounts and projects, which other files empty while they run; `closed-routes` empties
 * the accounts itself, to be in the state of a new installation. `kept-runs`, `key-warnings`,
 * `remote-addresses` and `person-extensions` need their project, which `projects.test.ts` empties
 * with the others.
 */
const ALONE = [
  "src/accounts/project-access.test.ts",
  "src/accounts/closed-routes.test.ts",
  "src/projects/branches/kept-runs.test.ts",
  "src/projects/confirmations/confirmations.test.ts",
  "src/projects/confirmations/key-warnings.test.ts",
  "src/projects/repository/remote-addresses.test.ts",
  "src/projects/environments/people/person-extensions.test.ts",
];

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
          test: { name: "api", exclude: [...(config.test?.exclude ?? []), ...ALONE] },
        },
        // After every other file: the tests share one database, whose accounts and projects the
        // files of each empty between their tests.
        {
          extends: true,
          test: {
            name: "access",
            include: ALONE,
            // They empty the same tables: one at a time.
            fileParallelism: false,
            sequence: { groupOrder: 1 },
          },
        },
      ],
    },
  };
});
