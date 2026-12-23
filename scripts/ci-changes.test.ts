import { describe, expect, it } from "vitest";

import { plan } from "#scripts/ci-changes";

const WEB = new Set(["@repo/web#test"]);
const BOTH = new Set(["@repo/web#test", "@repo/e2e#e2e"]);
const NONE = new Set<string>();
const API_BUILD = new Set(["@repo/api#build"]);

describe("plan", () => {
  it("runs the tests that turbo finds affected by a change of code", () => {
    expect(plan(["apps/web/src/main.tsx"], BOTH, new Set(["@repo/web#build"]))).toEqual({
      image: true,
      bootstrap: false,
      web: true,
      e2e: true,
      generator: false,
    });
    expect(plan(["apps/web/src/main.test.tsx"], WEB, new Set(["@repo/web#build"]))).toEqual({
      image: false,
      bootstrap: false,
      web: true,
      e2e: false,
      generator: false,
    });
    // The executor is in the image, never in the console or the e2e.
    expect(plan(["apps/executor/src/main.ts"], NONE, new Set(["@repo/executor#build"]))).toEqual({
      image: true,
      bootstrap: false,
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
    expect(plan(files, BOTH, API_BUILD)).toEqual({
      image: false,
      bootstrap: false,
      web: false,
      e2e: false,
      generator: false,
    });
  });

  it("reads Markdown that an app imports or copies as code", () => {
    expect(plan(["apps/web/src/locales/fr/versions.md"], BOTH, NONE).e2e).toBe(true);
    expect(plan(["packages/generator/base/README.md"], NONE, API_BUILD).image).toBe(true);
    // The user guide, which the console shows: turbo reads it as a file of the root.
    expect(plan(["docs/user/fr/runs.md"], NONE, NONE)).toEqual({
      image: true,
      bootstrap: false,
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
      expect(plan(["docs/dev/tests.md", file], NONE, NONE)).toEqual({
        image: true,
        bootstrap: true,
        web: true,
        e2e: true,
        generator: true,
      });
    }
  });

  it("checks a generated project when something it is made of changes", () => {
    expect(
      plan(["packages/generator/base/packages/workflow/src/store.ts"], NONE, NONE).generator,
    ).toBe(true);
    expect(plan(["packages/definition/src/schema.ts"], NONE, NONE).generator).toBe(true);
    // The project checks the format of its Markdown.
    expect(plan(["packages/generator/base/README.md"], NONE, NONE).generator).toBe(true);
    // The contract that check-project runs against the generated admin API.
    expect(plan(["packages/schemas/src/admin.ts"], NONE, NONE).generator).toBe(true);
    // An extension is added to a generated API.
    expect(plan(["packages/extensions/src/apply.ts"], NONE, NONE).generator).toBe(true);
    expect(plan(["packages/extension-sdk/src/nestjs.ts"], NONE, NONE).generator).toBe(true);
    expect(plan(["packages/schemas/src/projects.ts"], NONE, NONE).generator).toBe(false);
    expect(plan(["packages/generator/README.md"], NONE, NONE).generator).toBe(false);
    expect(plan(["apps/web/src/main.tsx"], BOTH, NONE).generator).toBe(false);
  });

  it("builds the image for what it is made of, and nothing else", () => {
    for (const file of [
      "Dockerfile",
      ".dockerignore",
      "turbo.json",
      "LICENSING.md",
      "apps/supervisor/src/main.ts",
      "apps/updater/src/main.ts",
      "docker/licenses/caddy.txt",
    ]) {
      expect(plan([file], NONE, NONE).image).toBe(true);
    }
    // A package the API is built from.
    expect(plan(["packages/db/migrations/0001_a.sql"], NONE, API_BUILD).image).toBe(true);
    for (const file of [
      "apps/e2e/src/layout.spec.ts",
      "apps/supervisor/src/main.test.ts",
      "scripts/promote.ts",
    ]) {
      expect(plan([file], NONE, NONE).image).toBe(false);
    }
  });

  it("starts a fresh clone only for what the bootstrap reads or tests", () => {
    for (const file of [
      "scripts/bootstrap.ts",
      "docker/postgres/init/01-roles.sh",
      "apps/api/.env.example",
      "turbo.json",
    ]) {
      expect(plan([file], NONE, NONE).bootstrap).toBe(true);
    }
    // What turbo finds: the package itself, or one it depends on.
    for (const task of ["@repo/db#test", "@repo/queue#test"]) {
      expect(plan(["packages/env/src/index.ts"], new Set([task]), NONE).bootstrap).toBe(true);
    }
    expect(plan(["apps/web/src/main.tsx"], BOTH, NONE).bootstrap).toBe(false);
    expect(plan(["Dockerfile"], NONE, NONE).bootstrap).toBe(false);
  });

  it("runs nothing more for a pull request with no file", () => {
    expect(plan([], NONE, NONE)).toEqual({
      image: false,
      bootstrap: false,
      web: false,
      e2e: false,
      generator: false,
    });
  });
});
