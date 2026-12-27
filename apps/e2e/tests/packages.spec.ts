import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { call } from "#fixtures/platform";

// The npm packages of a project, end to end (docs/test-plan/npm-packages-of-a-project.md): the
// real console, API and executor, over a bare repository the executor made, and a fake npm
// registry (fixtures/fake-npm-registry.ts) that the executor reads through NPM_REGISTRY.

// @network: the job `e2e-network` of the CI runs it, apart from the others, since pnpm reads the
// registry and nodejs.org to write the lockfile and a failure of those must not stop the merges.
test(
  "finds a package on npm, reads its page, adds it to the changes and takes it back",
  {
    tag: "@network",
  },
  async ({ page }) => {
    // pnpm resolves the repository's own pnpm and node runtime besides the package: more than the 30 s
    // of a test, which left the project behind for the retry.
    test.setTimeout(180_000);
    const project = await call<{ id: string }>("POST", "/projects", {
      name: `Packages journey ${randomUUID().slice(0, 8)}`,
      applications: [{ slug: "api", name: "API", type: "api" }],
    });
    try {
      await call("PUT", `/projects/${project.id}/repository`, { start: "empty" });
      // `dev` accepts changes; the others of a new repository are protected.
      await page.goto(`/projects/${project.id}/editor?branch=dev`);

      await page.getByRole("tab", { name: "Packages" }).click();
      await page.getByRole("searchbox", { name: "Search npm for a package" }).fill("e2e-clean");
      await page.getByRole("button", { name: /e2e-clean/ }).click();
      await expect(page.getByRole("heading", { name: /e2e-clean/ })).toBeVisible();

      await page.getByRole("button", { name: "Add to apps/api" }).click();
      const done = page.getByText("Added to your changes", { exact: false });
      const failed = page.getByText("The change failed");
      // Either one, then the failure said in full: pnpm's own words are what a run has to show.
      await expect(done.or(failed).first()).toBeVisible({ timeout: 150_000 });
      expect(await failed.allTextContents()).toEqual([]);
      await expect(done).toBeVisible();
      await expect(page.getByText(/Changes · [1-9]/)).toBeVisible();

      await page.getByRole("button", { name: "Cancel this change" }).click();
      // Giving up resets the page: its notice goes with the button, and nothing is left to commit.
      await expect(page.getByRole("button", { name: "Cancel this change" })).toBeHidden({
        timeout: 60_000,
      });
      await expect(page.getByText(/Changes · 0/)).toBeVisible();
    } finally {
      await call("DELETE", `/projects/${project.id}`).catch((error: unknown) => {
        console.warn(`The cleanup after the test failed: ${String(error)}`);
      });
    }
  },
);

test("warns of a critical flaw before adding a package that has one", async ({ page }) => {
  const project = await call<{ id: string }>("POST", "/projects", {
    name: `Packages flaw ${randomUUID().slice(0, 8)}`,
    applications: [{ slug: "api", name: "API", type: "api" }],
  });
  try {
    await call("PUT", `/projects/${project.id}/repository`, { start: "empty" });
    await page.goto(`/projects/${project.id}/editor?branch=dev`);

    await page.getByRole("tab", { name: "Packages" }).click();
    await page.getByRole("searchbox", { name: "Search npm for a package" }).fill("e2e-flawed");
    await page.getByRole("button", { name: /e2e-flawed/ }).click();
    await page.getByRole("tab", { name: "Security" }).click();
    await expect(page.getByRole("link", { name: "A critical flaw" })).toBeVisible();

    await page.getByRole("button", { name: "Add to apps/api" }).click();
    await expect(page.getByText(/has a critical known flaw/)).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByText(/Changes · 0/)).toBeVisible();
  } finally {
    await call("DELETE", `/projects/${project.id}`).catch((error: unknown) => {
      console.warn(`The cleanup after the test failed: ${String(error)}`);
    });
  }
});
