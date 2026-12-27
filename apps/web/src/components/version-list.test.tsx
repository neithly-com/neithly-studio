import "#src/styles.css";
import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { VersionList, type VersionRow } from "#src/components/version-list";
import { showLanguage } from "#src/i18n/i18n";

const rows: VersionRow[] = [
  { version: "1.4.0-beta.1", date: "2026-12-21T00:00:00Z" },
  { version: "1.3.0", date: "2026-12-22T00:00:00Z" },
  { version: "1.2.0", date: "2026-12-02T00:00:00Z", flaws: 1 },
  { version: "1.1.0", date: "2026-11-20T00:00:00Z" },
  { version: "1.0.2", date: "2026-11-05T00:00:00Z", revoked: true },
  { version: "0.9.0", date: "2026-09-30T00:00:00Z", deprecated: true },
];

const draw = async (props: Partial<Parameters<typeof VersionList>[0]> = {}) => {
  await showLanguage("fr");
  const onSwitch = vi.fn();
  const screen = await render(
    <VersionList
      rows={rows}
      installed="1.1.0"
      canSwitch
      onSwitch={onSwitch}
      formatDate={(date) => date.slice(0, 10)}
      {...props}
    />,
  );
  return { screen, onSwitch };
};

it("offers to go forward and back, the latest in primary, and never to a revoked version", async () => {
  const { screen, onSwitch } = await draw();
  await expect.element(screen.getByRole("button", { name: "Passer à 1.3.0" })).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Passer à 1.2.0" })).toBeVisible();
  // The groups other than the installed one's and the newest are folded.
  await expect
    .element(screen.getByRole("button", { name: "Revenir à 0.9.0" }))
    .not.toBeInTheDocument();
  await screen.getByRole("button", { name: /^0\.x/ }).click();
  await expect.element(screen.getByRole("button", { name: "Revenir à 0.9.0" })).toBeVisible();
  // A revoked version is shown, struck out, with no way to switch to it.
  await expect.element(screen.getByText("révoquée")).toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: /(Passer|Revenir) à 1\.0\.2/ }))
    .not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Passer à 1.2.0" }).click();
  expect(onSwitch).toHaveBeenCalledWith("1.2.0");
});

it("asks before going back, and does nothing when it is given up", async () => {
  const { screen, onSwitch } = await draw();
  await screen.getByRole("button", { name: /^0\.x/ }).click();
  await screen.getByRole("button", { name: "Revenir à 0.9.0" }).click();
  await expect.poll(() => screen.getByRole("alert").element().textContent).toContain("Confirmer");
  expect(onSwitch).not.toHaveBeenCalled();
  await screen.getByRole("button", { name: "Annuler" }).click();
  await expect.element(screen.getByRole("alert")).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "Revenir à 0.9.0" }).click();
  await screen.getByRole("button", { name: "Revenir", exact: true }).click();
  expect(onSwitch).toHaveBeenCalledWith("0.9.0");
});

it("hides the pre-releases until asked, and says how many", async () => {
  const { screen } = await draw();
  await expect.element(screen.getByText(/1 préversion masquée/)).toBeVisible();
  await expect.element(screen.getByText("1.4.0-beta.1")).not.toBeInTheDocument();
  await screen.getByRole("checkbox", { name: "Voir les préversions" }).click();
  await expect.element(screen.getByText("1.4.0-beta.1")).toBeVisible();
});

it("says a flaw only where the tool knows one, and nothing for a version it knows nothing of", async () => {
  const { screen } = await draw();
  await expect.element(screen.getByText("1 faille connue")).toBeVisible();
  await expect.element(screen.getByText(/failles? connues?/)).toHaveLength(1);
});

it("leaves out the buttons for a reader", async () => {
  const { screen } = await draw({ canSwitch: false });
  await expect
    .element(screen.getByRole("button", { name: /Passer à|Revenir à/ }))
    .not.toBeInTheDocument();
});

it("keeps a list of hundreds light: only the first rows of an open group, more on demand", async () => {
  const many: VersionRow[] = Array.from({ length: 300 }, (_, index) => ({
    version: `3.0.${300 - index}`,
    date: null,
  }));
  const { screen } = await draw({ rows: many, installed: "3.0.150" });
  expect(document.querySelectorAll("li").length).toBeLessThan(60);
  await screen.getByRole("button", { name: /Voir 40 de plus/ }).click();
  expect(document.querySelectorAll("li").length).toBeGreaterThan(60);
  await screen.getByRole("searchbox").fill("3.0.7");
  await expect.element(screen.getByText("3.0.7", { exact: true })).toBeVisible();
});

it("says there is nothing, and not an error, for an empty list", async () => {
  const { screen } = await draw({ rows: [], installed: undefined });
  await expect.element(screen.getByText("Aucune version connue.")).toBeVisible();
});
