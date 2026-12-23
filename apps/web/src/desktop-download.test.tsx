// The installer of the desktop application, in the settings of a browser (ADR 0054): the link of
// each system, the one of this browser first; nothing in the application itself.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { installerUrl, releaseApiUrl, releaseUrl, systemOf } from "#src/lib/desktop";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

// The tests run as in the application (test-setup.ts); the one of the browser removes the door.
const door = (window as { desktop?: unknown }).desktop;
beforeEach(() => {
  (window as { desktop?: unknown }).desktop = door;
});

describe("the system of a browser", () => {
  it.each([
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0", "windows"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1", "macos"],
    ["Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0", "linux"],
    ["Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile", undefined],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", undefined],
    ["curl/8", undefined],
  ])("reads %j as %j", (agent, system) => {
    expect(systemOf(agent)).toBe(system);
  });

  it("links an installer that never changes name, whatever the version", () => {
    expect(installerUrl("windows")).toBe(
      "https://github.com/neithly-com/nocode-platform/releases/latest/download/neithly-studio-windows.exe",
    );
  });
});

describe("the release of a channel", () => {
  it("is the last release for main, and for a branch with no installers", () => {
    expect(releaseUrl("main")).toBe(
      "https://github.com/neithly-com/nocode-platform/releases/latest",
    );
    expect(releaseUrl("feature/x")).toBe(releaseUrl("main"));
    expect(releaseApiUrl("main")).toBe(
      "https://api.github.com/repos/neithly-com/nocode-platform/releases/latest",
    );
  });

  it("is the rolling pre-release of its own branch for dev and staging", () => {
    expect(installerUrl("windows", "staging")).toBe(
      "https://github.com/neithly-com/nocode-platform/releases/download/desktop-staging/neithly-studio-windows.exe",
    );
    expect(releaseUrl("dev")).toBe(
      "https://github.com/neithly-com/nocode-platform/releases/tag/desktop-dev",
    );
    expect(releaseApiUrl("staging")).toContain("/releases/tags/desktop-staging");
  });
});

describe("the desktop application, in the settings", () => {
  it("follows the branch of the instance", async () => {
    delete (window as { desktop?: unknown }).desktop;
    worker.use(
      http.get("*/tool/version", () =>
        HttpResponse.json({
          version: "abc1234",
          commit: "abc1234",
          channel: "staging",
          image: null,
          check: "current",
          checkedAt: null,
          latest: null,
        }),
      ),
    );
    const screen = await renderApp("/settings");
    await expect
      .element(screen.getByRole("link", { name: "Windows" }))
      .toHaveAttribute("href", expect.stringContaining("/releases/download/desktop-staging/"));
  });

  it("links the installer of a release made before the rename under its old name", async () => {
    delete (window as { desktop?: unknown }).desktop;
    const OLD_file = "nocode-windows.exe";
    worker.use(
      http.get("https://api.github.com/repos/neithly-com/nocode-platform/releases/*", () =>
        HttpResponse.json({ assets: [{ name: OLD_file }] }),
      ),
    );
    const screen = await renderApp("/settings");
    await expect
      .element(screen.getByRole("link", { name: "Windows" }))
      .toHaveAttribute("href", expect.stringContaining(`/releases/latest/download/${OLD_file}`));
  });

  it("says so, instead of a link that fails, when nothing is published", async () => {
    delete (window as { desktop?: unknown }).desktop;
    worker.use(
      http.get("https://api.github.com/repos/neithly-com/nocode-platform/releases/*", () =>
        HttpResponse.json({ message: "Not Found" }, { status: 404 }),
      ),
    );
    const screen = await renderApp("/settings");
    await expect.element(screen.getByText(/Aucun installeur n'est encore publié/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Windows" }).query()).toBeNull();
  });

  it("offers the installer of each system in a browser", async () => {
    delete (window as { desktop?: unknown }).desktop;
    const screen = await renderApp("/settings");
    const section = screen;
    await expect
      .element(screen.getByRole("heading", { name: "Application de bureau" }))
      .toBeVisible();
    for (const [name, file] of [
      ["Windows", "neithly-studio-windows.exe"],
      ["macOS", "neithly-studio-macos.dmg"],
      ["Linux", "neithly-studio-linux.AppImage"],
    ] as const) {
      await expect
        .element(section.getByRole("link", { name }))
        .toHaveAttribute("href", expect.stringContaining(`/releases/latest/download/${file}`));
    }
  });

  it("is not there in the application, which is the one downloaded", async () => {
    const screen = await renderApp("/settings");
    await expect.element(screen.getByRole("heading", { name: "Version de l'outil" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Application de bureau" }).query()).toBeNull();
  });
});

describe("the desktop application, in the header of a browser (R10)", () => {
  const header = (screen: Awaited<ReturnType<typeof renderApp>>) =>
    screen.getByRole("link", { name: "Télécharger l'application bureau" });

  beforeEach(() => localStorage.removeItem("neithly-studio.desktop-downloaded"));

  it("offers the installer of this system on every page, and leaves it once pressed", async () => {
    delete (window as { desktop?: unknown }).desktop;
    const screen = await renderApp("/settings");
    const button = header(screen);
    await expect
      .element(button)
      .toHaveAttribute(
        "href",
        expect.stringContaining("/releases/latest/download/neithly-studio-"),
      );
    // Discreet: no button of its own colour, and it ends the bar.
    const bar = button.element().closest("header")!.getBoundingClientRect();
    expect(button.element().getBoundingClientRect().right).toBeGreaterThan(bar.right - 200);

    // The download itself is the browser's: only the click is kept.
    button.element().addEventListener("click", (event) => event.preventDefault());
    await button.click();
    // Still there as the click ends, so that the browser can follow the link; gone a moment later.
    expect(header(screen).query()).not.toBeNull();
    await expect.poll(() => header(screen).query(), { timeout: 4000 }).toBeNull();
    expect(localStorage.getItem("neithly-studio.desktop-downloaded")).toBe("1");
  });

  it("does not ask GitHub again when the page is reloaded, refused or not", async () => {
    delete (window as { desktop?: unknown }).desktop;
    let asked = 0;
    worker.use(
      http.get("https://api.github.com/repos/neithly-com/nocode-platform/releases/*", () => {
        asked += 1;
        return HttpResponse.json({ message: "rate limit" }, { status: 403 });
      }),
    );
    const first = await renderApp("/settings");
    await expect.element(header(first)).toBeVisible();
    await expect.poll(() => asked).toBe(1);
    await first.unmount();

    const again = await renderApp("/settings", { keepPreferences: true });
    await expect.element(header(again)).toBeVisible();
    await expect.element(again.getByRole("link", { name: "Windows" })).toBeVisible();
    expect(asked).toBe(1);
  });

  it("is not there in the application, which is the one downloaded", async () => {
    const screen = await renderApp("/settings");
    await expect.element(screen.getByRole("heading", { name: "Version de l'outil" })).toBeVisible();
    expect(header(screen).query()).toBeNull();
  });
});
