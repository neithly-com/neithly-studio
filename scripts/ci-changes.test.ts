import { describe, expect, it } from "vitest";

import { plan } from "#scripts/ci-changes";

const WEB = new Set(["@repo/web#test"]);
const BOTH = new Set(["@repo/web#test", "@repo/e2e#e2e"]);
const NONE = new Set<string>();

describe("plan", () => {
  it("runs the tests that turbo finds affected by a change of code", () => {
    expect(plan(["apps/web/src/main.tsx"], BOTH)).toEqual({
      code: true,
      web: true,
      e2e: true,
      generator: false,
    });
    expect(plan(["apps/web/src/main.test.tsx"], WEB)).toEqual({
      code: true,
      web: true,
      e2e: false,
      generator: false,
    });
    // The executor is in the image, never in the console or the e2e.
    expect(plan(["apps/executor/src/main.ts"], NONE)).toEqual({
      code: true,
      web: false,
      e2e: false,
      generator: false,
    });
  });

  it("skips all but the full check for documentation alone", () => {
    const files = [
      "docs/dev/tests.md",
      "README.md",
      "apps/e2e/README.md",
      ".github/ISSUE_TEMPLATE/bug.yml",
      ".github/workflows/release.yml",
    ];
    // Whatever turbo says: it reads the root, which holds the docs, as a package of its own.
    expect(plan(files, BOTH)).toEqual({
      code: false,
      web: false,
      e2e: false,
      generator: false,
    });
  });

  it("reads Markdown that an app imports or copies as code", () => {
    expect(plan(["apps/web/src/locales/fr/versions.md"], BOTH).e2e).toBe(true);
    expect(plan(["packages/generator/base/README.md"], NONE).code).toBe(true);
    // The user guide, which the console shows: turbo reads it as a file of the root.
    expect(plan(["docs/user/fr/runs.md"], NONE)).toEqual({
      code: true,
      web: true,
      e2e: false,
      generator: false,
    });
  });

  it("runs everything when the CI, the catalog or the lockfile changes", () => {
    for (const file of [
      ".github/workflows/ci.yml",
      ".github/actions/setup-pnpm/action.yml",
      "pnpm-workspace.yaml",
      "pnpm-lock.yaml",
      "package.json",
    ]) {
      expect(plan(["docs/dev/tests.md", file], NONE)).toEqual({
        code: true,
        web: true,
        e2e: true,
        generator: true,
      });
    }
  });

  it("checks a generated project when something it is made of changes", () => {
    expect(plan(["packages/generator/base/packages/workflow/src/store.ts"], NONE).generator).toBe(
      true,
    );
    expect(plan(["packages/definition/src/schema.ts"], NONE).generator).toBe(true);
    // The project checks the format of its Markdown.
    expect(plan(["packages/generator/base/README.md"], NONE).generator).toBe(true);
    // The contract that check-project runs against the generated admin API.
    expect(plan(["packages/schemas/src/admin.ts"], NONE).generator).toBe(true);
    expect(plan(["packages/schemas/src/projects.ts"], NONE).generator).toBe(false);
    expect(plan(["packages/generator/README.md"], NONE).generator).toBe(false);
    expect(plan(["apps/web/src/main.tsx"], BOTH).generator).toBe(false);
  });

  it("runs nothing more for a pull request with no file", () => {
    expect(plan([], NONE)).toEqual({
      code: false,
      web: false,
      e2e: false,
      generator: false,
    });
  });
});
