// Several choices among a list (R22): each one picked is a chip, the field is the search of the
// list, and where the order means something the chips move.
import "../../styles.css";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import { MultiCombobox } from "#src/components/ui/multi-combobox";
import { Select } from "#src/components/ui/select";

const COLUMNS = ["id", "nom", "adresse", "date_debut"].map((value) => ({ value }));

function Columns({ orderable = false, seen }: { orderable?: boolean; seen?: string[][] }) {
  const [value, setValue] = useState<string[]>([]);
  return (
    <MultiCombobox
      aria-label="Columns"
      mono
      orderable={orderable}
      options={COLUMNS}
      value={value}
      onValueChange={(next) => {
        seen?.push(next);
        setValue(next);
      }}
    />
  );
}

const chips = (root: Element) =>
  [...root.querySelectorAll("button[aria-label^='Retirer ']")].map((button) =>
    button.getAttribute("aria-label")?.replace("Retirer ", ""),
  );

describe("a multiple choice with a search", () => {
  it("lists every choice, keeps those that hold the words typed, and picks them as chips", async () => {
    const seen: string[][] = [];
    const screen = await render(<Columns seen={seen} />);
    const field = screen.getByRole("combobox", { name: "Columns" });
    await field.click();
    await expect.element(screen.getByRole("option", { name: "adresse" })).toBeVisible();
    await userEvent.keyboard("DATE");
    await expect.element(screen.getByRole("option", { name: "nom" })).not.toBeInTheDocument();
    await screen.getByRole("option", { name: "date_debut" }).click();
    expect(seen.at(-1)).toEqual(["date_debut"]);
    await expect.element(screen.getByRole("button", { name: "Retirer date_debut" })).toBeVisible();
  });

  // Beside a selector, a chip in it or not, its frame ended lower than the other's.
  it("is as high as the other fields, empty and with a chip", async () => {
    const screen = await render(
      <>
        <Select aria-label="Beside" />
        <Columns />
      </>,
    );
    const beside = screen.getByRole("combobox", { name: "Beside" }).element();
    const expected = beside.getBoundingClientRect().height;
    const field = screen.getByRole("combobox", { name: "Columns" });
    const height = () => field.element().parentElement!.getBoundingClientRect().height;
    expect(height()).toBe(expected);
    await field.click();
    await screen.getByRole("option", { name: "id" }).click();
    await expect.element(screen.getByRole("button", { name: "Retirer id" })).toBeVisible();
    expect(height()).toBe(expected);
  });

  it("takes a chip off with its button", async () => {
    const seen: string[][] = [];
    const screen = await render(<Columns seen={seen} />);
    await screen.getByRole("combobox", { name: "Columns" }).click();
    await screen.getByRole("option", { name: "id" }).click();
    await screen.getByRole("option", { name: "nom" }).click();
    await userEvent.keyboard("{Escape}");
    await screen.getByRole("button", { name: "Retirer id" }).click();
    expect(seen.at(-1)).toEqual(["nom"]);
  });

  it("moves a chip with Alt and the arrows when the order means something", async () => {
    const seen: string[][] = [];
    const screen = await render(<Columns orderable seen={seen} />);
    await screen.getByRole("combobox", { name: "Columns" }).click();
    await screen.getByRole("option", { name: "id" }).click();
    await screen.getByRole("option", { name: "nom" }).click();
    await screen.getByRole("option", { name: "adresse" }).click();
    await userEvent.keyboard("{Escape}");
    expect(seen.at(-1)).toEqual(["id", "nom", "adresse"]);
    const chip = screen.getByRole("button", { name: "Retirer adresse" }).element().parentElement!;
    chip.focus();
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(seen.at(-1)).toEqual(["id", "adresse", "nom"]);
    expect(chips(document.body)).toEqual(["id", "adresse", "nom"]);
  });

  it("leaves the chips where they are when the order means nothing", async () => {
    const seen: string[][] = [];
    const screen = await render(<Columns seen={seen} />);
    await screen.getByRole("combobox", { name: "Columns" }).click();
    await screen.getByRole("option", { name: "id" }).click();
    await screen.getByRole("option", { name: "nom" }).click();
    await userEvent.keyboard("{Escape}");
    const chip = screen.getByRole("button", { name: "Retirer nom" }).element().parentElement!;
    chip.focus();
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(seen.at(-1)).toEqual(["id", "nom"]);
  });

  it("takes the Escape that closes its list, so what is around it stays open", async () => {
    const escapes: boolean[] = [];
    const listen = (event: KeyboardEvent) => {
      if (event.key === "Escape") escapes.push(event.defaultPrevented);
    };
    window.addEventListener("keydown", listen);
    try {
      const screen = await render(<Columns />);
      await screen.getByRole("combobox", { name: "Columns" }).click();
      await expect.element(screen.getByRole("option", { name: "nom" })).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await expect.element(screen.getByRole("option", { name: "nom" })).not.toBeInTheDocument();
      // Taken: it never reaches a drawer that listens on the window. A second one, the list
      // closed, does.
      expect(escapes).toEqual([]);
      await userEvent.keyboard("{Escape}");
      expect(escapes).toEqual([false]);
    } finally {
      window.removeEventListener("keydown", listen);
    }
  });
});
