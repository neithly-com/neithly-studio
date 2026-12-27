import "#src/styles.css";
import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { BringsList } from "#src/components/extensions/extension-brings";
import { useBringsOf } from "#src/components/extensions/what-it-brings";
import { showLanguage } from "#src/i18n/i18n";
import { emptyPreview } from "#src/test-preview";

// The switches of « Ce qu'elle apporte » (ADR 0097, mockups « permissions-ajout »).

const view = (
  id: string,
  name: string,
  patch: Partial<ExtensionPreview["elements"][number]> = {},
) => ({
  id,
  kind: id.split(":")[0] as ExtensionPreview["elements"][number]["kind"],
  name,
  lock: null,
  off: false,
  followedBy: [],
  ...patch,
});
const FORGOT = "route:POST /auth/forgot";
const RESET = "route:POST /auth/reset";
const preview: ExtensionPreview = {
  ...emptyPreview,
  routes: [
    { method: "POST", path: "/auth/login" },
    { method: "POST", path: "/auth/forgot" },
    { method: "POST", path: "/auth/reset" },
  ],
  env: [{ name: "AUTH_RESET_URL", secret: false }],
  elements: [
    view("route:POST /auth/login", "POST /auth/login", { lock: "required" }),
    view(FORGOT, "POST /auth/forgot", { off: true }),
    view(RESET, "POST /auth/reset", { off: true }),
    view("env:AUTH_RESET_URL", "AUTH_RESET_URL", { off: true, followedBy: [FORGOT, RESET] }),
    view("file:src/hash.ts", "src/hash.ts", { lock: "required" }),
    view("file:src/reset.ts", "src/reset.ts", { off: true, followedBy: [FORGOT, RESET] }),
  ],
};

function Brings({ onToggle }: { onToggle: (id: string, on: boolean) => void }) {
  const off = new Set([FORGOT, RESET]);
  return <BringsList kinds={useBringsOf()(preview, { off, onToggle })} />;
}

it("counts what is on, locks what is needed and says what an element off takes with it", async () => {
  await showLanguage("fr");
  const onToggle = vi.fn();
  const screen = await render(<Brings onToggle={onToggle} />);
  await expect.element(screen.getByText("1 sur 3", { exact: true })).toBeVisible();
  await expect.element(screen.getByText("0 sur 1", { exact: true })).toBeVisible();
  await expect.element(screen.getByText("1 sur 2", { exact: true })).toBeVisible();
  // A needed element has a disabled switch; one that is only off by what it served too.
  await expect.element(screen.getByRole("switch", { name: "POST /auth/login" })).toBeDisabled();
  await expect.element(screen.getByRole("switch", { name: "AUTH_RESET_URL" })).toBeDisabled();
  await expect
    .element(
      screen.getByText("Ne servait qu'aux routes POST /auth/forgot et POST /auth/reset").first(),
    )
    .toBeVisible();
  // A route off by choice can be turned on again.
  await screen.getByRole("switch", { name: "POST /auth/forgot" }).click();
  expect(onToggle).toHaveBeenCalledWith(FORGOT, true);
});

function Plain() {
  return <BringsList kinds={useBringsOf()(preview)} />;
}

it("has no switch when the console is not asked to choose", async () => {
  await showLanguage("fr");
  const screen = await render(<Plain />);
  await expect.element(screen.getByRole("switch")).not.toBeInTheDocument();
});
