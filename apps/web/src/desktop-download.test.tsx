// The installer of the desktop application, in the settings of a browser (ADR 0054): the link of
// each system, the one of this browser first; nothing in the application itself.
import "./styles.css";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { installerUrl, systemOf } from "#src/lib/desktop";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

mockApi(getListProjectsMockHandler({ projects: [project] }));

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
      "https://github.com/neithly-com/nocode-platform/releases/latest/download/nocode-windows.exe",
    );
  });
});

describe("the desktop application, in the settings", () => {
  it("offers the installer of each system in a browser", async () => {
    delete (window as { desktop?: unknown }).desktop;
    const screen = await renderApp("/settings");
    const section = screen;
    await expect
      .element(screen.getByRole("heading", { name: "Application de bureau" }))
      .toBeVisible();
    for (const [name, file] of [
      ["Windows", "nocode-windows.exe"],
      ["macOS", "nocode-macos.dmg"],
      ["Linux", "nocode-linux.AppImage"],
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
