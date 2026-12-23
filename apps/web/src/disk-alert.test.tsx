import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

const disk = (level: "ok" | "low" | "full") =>
  worker.use(http.get("*/tool/disk", () => HttpResponse.json({ level, free: 1.8e9, total: 40e9 })));

const mark = "Alertes et erreurs : le disque du serveur est presque plein";

describe("the disk of the server", () => {
  it("marks the top bar when it is almost full, and lists it with a way to the guide", async () => {
    disk("low");
    const screen = await renderApp("/");

    await screen.getByRole("button", { name: mark }).click();

    await expect
      .element(screen.getByRole("link", { name: /il reste 1,8 Go sur 40 Go/ }))
      .toHaveAttribute("href", expect.stringContaining("#when-the-disk-fills-up"));
    await expect.element(screen.getByRole("alert")).not.toBeInTheDocument();
  });

  it("says across the page that it is full", async () => {
    disk("full");
    const screen = await renderApp("/");

    await expect
      .element(screen.getByRole("alert"))
      .toMatchTextContent(/Le disque du serveur est plein/);
    await expect.element(screen.getByRole("button", { name: mark })).not.toBeInTheDocument();
  });

  it("says nothing while there is room", async () => {
    disk("ok");
    const screen = await renderApp("/");

    await expect.element(screen.getByRole("heading", { name: "Projets", level: 1 })).toBeVisible();
    await expect.element(screen.getByRole("alert")).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: mark })).not.toBeInTheDocument();
  });

  it("keeps a page that fills the screen from scrolling under the banner", async () => {
    disk("full");
    const screen = await renderApp("/");
    await expect.element(screen.getByRole("alert")).toBeVisible();

    const banner = screen.getByRole("alert").element() as HTMLElement;
    const covered = () =>
      document.documentElement.style.getPropertyValue("--banner-h") === `${banner.offsetHeight}px`;
    await expect.poll(covered).toBe(true);
  });

  it("marks the wide editor with no repository", async () => {
    disk("low");
    await page.viewport(1280, 800);
    worker.use(
      http.get("*/projects/:projectId/repository", () => new HttpResponse(null, { status: 503 })),
    );
    const screen = await renderApp(`/projects/${project.slug}/editor`);

    await expect.element(screen.getByRole("button", { name: mark })).toBeVisible();
  });
});
