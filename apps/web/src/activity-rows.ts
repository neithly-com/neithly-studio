// What the editor tests do with the Activity menu of the header: open it, then a row of it.
import { expect } from "vitest";

import type { renderApp } from "#src/testing";

type Screen = Awaited<ReturnType<typeof renderApp>>;

export const SOON = { timeout: 5000 };

/**
 * Opens a status of the branch by what its row says, in the menu of the activity (a failure is a
 * row like the others, which counts on the button), and gives what opens under it. `name` is the
 * start of what the row says: its state, then when.
 */
export async function openBadge(screen: Screen, name: string | RegExp, popup: string) {
  const activity = screen.getByRole("button", { name: /^Activité/ });
  await expect.element(activity, SOON).toBeVisible();
  if ((activity.element() as HTMLElement).getAttribute("aria-expanded") !== "true") {
    await activity.click();
  }
  const opened = screen.getByRole("group", { name: popup });
  const header = opened.getByRole("button").first();
  const start = typeof name === "string" ? new RegExp(`^${RegExp.escape(name)}`) : name;
  await expect.element(header, SOON).toHaveAccessibleName(start);
  if (header.element().getAttribute("aria-expanded") !== "true") await header.click();
  return opened;
}

/** Opens the menu, then the row of a status by the name of its group; `name` is what it says. */
export async function openRow(screen: Screen, name: string | RegExp, popup: string) {
  await screen.getByRole("button", { name: /^Activité/ }).click();
  const row = screen.getByRole("group", { name: popup });
  const header = row.getByRole("button").first();
  await expect.element(header, SOON).toHaveAccessibleName(name);
  await header.click();
  return row;
}
