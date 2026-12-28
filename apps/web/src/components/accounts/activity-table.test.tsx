// The activity table is drawn on the common base (#2398): a named frame that scrolls inside itself
// when it is wider than the room it has, with its sortable titles saying their order.
import "../../styles.css";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { ActivityTable } from "#src/components/accounts/activity-table";
import { showLanguage } from "#src/i18n/i18n";

const events = [
  {
    id: "00000000-0000-0000-0000-000000000001",
    kind: "role_changed",
    email: "grace@example.com",
    accountName: "Grace Hopper",
    avatarUrl: null,
    actorName: "Ada Lovelace",
    detail: "developer",
    userAgent: null,
    createdAt: "2026-05-01T10:00:00.000Z",
  },
] as const;

afterEach(() => page.viewport(1280, 800));

describe.each([
  ["en", "Activity of all the accounts", "Show the next columns"],
  ["fr", "Activité de tous les comptes", "Voir les colonnes suivantes"],
] as const)("the activity table (%s)", (language, name, next) => {
  it("scrolls inside its own frame on a phone and says its sort", async () => {
    await showLanguage(language);
    await page.viewport(390, 800);
    const screen = await render(
      <div style={{ width: 340 }}>
        <ActivityTable
          events={events}
          order={{ sort: "person", direction: "asc" }}
          onOrder={() => undefined}
        />
      </div>,
    );
    await expect.element(screen.getByRole("region", { name })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: next })).toBeVisible();
    expect(screen.getByRole("columnheader").elements()).toHaveLength(5);
    await expect
      .element(screen.getByRole("columnheader").nth(1))
      .toHaveAttribute("aria-sort", "ascending");
    expect(document.documentElement.scrollWidth > window.innerWidth).toBe(false);
  });
});
