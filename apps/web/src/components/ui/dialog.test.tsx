// A dialog taller than the screen (« Nouveau workflow » with its access field, on a laptop): it
// scrolls inside itself and its buttons stay in view, so "Create" is never below the screen.
import "../../styles.css";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { DialogActions, DialogShell } from "#src/components/ui/dialog";

function Tall({ placement }: { placement: "center" | "top" }) {
  return (
    <DialogShell
      open
      onOpenChange={() => {}}
      label="Long"
      placement={placement}
      className="max-w-md p-5"
    >
      <form className="flex flex-col gap-4">
        <div style={{ height: 1200 }}>Fields</div>
        <DialogActions>
          <button type="submit">Create</button>
        </DialogActions>
      </form>
    </DialogShell>
  );
}

describe("a dialog taller than the screen", () => {
  it.each(["center", "top"] as const)(
    "is bounded by the screen and keeps its buttons in view (%s)",
    async (placement) => {
      await page.viewport(1000, 600);
      const screen = await render(<Tall placement={placement} />);
      await expect.element(screen.getByRole("dialog", { name: "Long" })).toBeVisible();
      const dialog = screen.getByRole("dialog", { name: "Long" }).element();
      expect(dialog.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
      // Scrolls inside itself, not the page behind it.
      expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight);
      const create = screen
        .getByRole("button", { name: "Create" })
        .element()
        .getBoundingClientRect();
      expect(create.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(create.top).toBeGreaterThanOrEqual(0);
    },
  );
});
