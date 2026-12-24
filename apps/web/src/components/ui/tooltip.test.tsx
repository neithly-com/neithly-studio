import { Popover } from "@base-ui/react/popover";
import { X } from "lucide-react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import { Button } from "#src/components/ui/button";
import { CutText } from "#src/components/ui/cut-text";
import { IconButton } from "#src/components/ui/icon-button";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { Tooltip } from "#src/components/ui/tooltip";

describe("the tooltips and the notch of a popover", () => {
  it("shows the tooltip of an icon button when hovered, never as a native title", async () => {
    const screen = await render(
      <IconButton label="Fermer" title="Fermer la fenêtre">
        <X aria-hidden />
      </IconButton>,
    );
    const button = screen.getByRole("button", { name: "Fermer", exact: true });
    await expect.element(button).not.toHaveAttribute("title");
    await button.hover();
    await expect.element(screen.getByText("Fermer la fenêtre"), { timeout: 3000 }).toBeVisible();
  });

  it("shows it at the focus from the keyboard too, with a notch", async () => {
    const screen = await render(
      <Tooltip content="Une aide">
        <Button>Aide</Button>
      </Tooltip>,
    );
    (screen.getByRole("button").element() as HTMLElement).focus();
    await expect.element(screen.getByText("Une aide"), { timeout: 3000 }).toBeVisible();
    expect(document.querySelector("[data-side]")).not.toBeNull();
    expect(document.querySelector("[data-base-ui-tooltip-trigger]")).not.toBeNull();
  });

  it("gives a popover a notch pointing at its button", async () => {
    const screen = await render(
      <PopoverRoot>
        <Popover.Trigger render={<Button />}>Ouvrir</Popover.Trigger>
        <PopoverPopup label="Réglage">contenu</PopoverPopup>
      </PopoverRoot>,
    );
    await screen.getByRole("button", { name: "Ouvrir" }).click();
    await expect.element(screen.getByText("contenu")).toBeVisible();
    const popup = document.querySelector('[role="dialog"]');
    expect(popup?.querySelector("[data-side]")).not.toBeNull();
  });

  it("lets Escape through to what is open under it, once the tooltip is shown", async () => {
    const screen = await render(
      <Tooltip content="Une aide">
        <Button>Aide</Button>
      </Tooltip>,
    );
    await screen.getByRole("button").hover();
    await expect.element(screen.getByText("Une aide"), { timeout: 3000 }).toBeVisible();
    // What listens on the page, as a menu or a pane under the tip does.
    const reached = new Promise<boolean>((resolve) => {
      document.addEventListener(
        "keydown",
        (event) => resolve(event.key === "Escape" && !event.defaultPrevented),
        {
          once: true,
        },
      );
    });
    await userEvent.keyboard("{Escape}");
    expect(await reached).toBe(true);
    await expect.poll(() => screen.getByText("Une aide").query()).toBeNull();
  });

  it("leaves its child alone when it has nothing to say", async () => {
    const screen = await render(
      <Tooltip content={undefined}>
        <Button>Aide</Button>
      </Tooltip>,
    );
    (screen.getByRole("button").element() as HTMLElement).focus();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(document.querySelector("[data-base-ui-tooltip-trigger]")).toBeNull();
  });

  it("keeps the whole value of a cut text in its title, and none when empty", async () => {
    const screen = await render(
      <>
        <CutText title="Un très long nom" className="truncate">
          Un très…
        </CutText>
        <CutText as="p" title="">
          vide
        </CutText>
      </>,
    );
    await expect.element(screen.getByText("Un très…")).toHaveAttribute("title", "Un très long nom");
    await expect.element(screen.getByText("vide")).not.toHaveAttribute("title");
  });
});
