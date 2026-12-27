import { expect, test } from "@playwright/test";

import { call, cleaning } from "#fixtures/platform";

// Importing an extension from GitHub and updating it, end to end (docs/test-plan/extensions-of-the-
// instance.md): the real console and API, over a fake GitHub (fixtures/fake-github.ts) that the API
// reads through EXTENSION_GITHUB_API_URL and EXTENSION_GITHUB_CODELOAD_URL, and a folder of
// extensions of its own. The repository has two versions of one extension, 1.0.0 and 1.1.0.

const REPOSITORY = "e2e-owner/e2e-kind";

/** Uninstalls the extension of the fake repository, if an earlier run left it. */
async function forget() {
  const { extensions } = await call<{
    extensions: { id: string; source: { repository: string } }[];
  }>("GET", "/extensions");
  for (const one of extensions.filter((each) => each.source.repository === REPOSITORY)) {
    await call("DELETE", `/extensions/${encodeURIComponent(one.id)}`);
  }
}

test("imports an extension at an older version, then updates it to the latest", async ({
  page,
}) => {
  await cleaning(forget, async () => {
    await page.goto("/extensions");
    await page.getByRole("button", { name: "Import an extension" }).click();
    const dialog = page.getByRole("dialog", { name: "Import an extension" });
    await dialog.getByRole("textbox", { name: "Repository" }).fill(REPOSITORY);
    await dialog.getByRole("button", { name: "Read" }).click();

    // Read at its latest tag; the version before it is chosen, so that there is something to update to.
    await expect(dialog.getByText("E2E Kind")).toBeVisible();
    await expect(dialog.getByText("1.1.0")).toBeVisible();
    await dialog.getByRole("combobox", { name: "Version" }).click();
    await page.getByRole("option", { name: "v1.0.0" }).click();
    await expect(dialog.getByText("1.0.0")).toBeVisible();
    await dialog.getByRole("button", { name: "Install" }).click();

    // The dialog closes on the page of the extension, which looks for a newer version.
    await expect(page.getByRole("heading", { name: "E2E Kind" })).toBeVisible();
    // The update of an extension the marketplace does not list is offered on its Versions tab.
    await page.getByRole("tab", { name: "Versions" }).click();
    await page.getByRole("button", { name: "Update to 1.1.0" }).click();
    await expect(page.getByText("Updated to 1.1.0.")).toBeVisible();
    await expect(page.getByText("Up to date")).toBeVisible();
    // Kept by the instance, not only said on the page.
    const { extensions } = await call<{
      extensions: { version: string; source: { repository: string; ref: string } }[];
    }>("GET", "/extensions");
    const installed = extensions.find((each) => each.source.repository === REPOSITORY);
    expect(installed).toMatchObject({ version: "1.1.0", source: { ref: "v1.1.0" } });
  });
});
