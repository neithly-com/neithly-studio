// A list that grows with the project is a search bar: opened, it lists every choice; typed in, it
// keeps those that match, accents and case aside; leaving it unpicked puts the choice back.
import "../../styles.css";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import { Combobox, type ComboboxOption } from "#src/components/ui/combobox";

const EVENTS: ComboboxOption[] = [
  { value: "chantier.termine", description: "A site is done" },
  { value: "facture.validee" },
  { value: "heures.saisies", label: "Heures saisies" },
];

function Events({ onPick }: { onPick?: (value: string) => void }) {
  const [value, setValue] = useState("chantier.termine");
  return (
    <Combobox
      aria-label="Event"
      mono
      options={EVENTS}
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onPick?.(next);
      }}
    />
  );
}

describe("a list with a search", () => {
  it("says its choice, and opens on the whole list", async () => {
    const screen = await render(<Events />);
    const field = screen.getByRole("combobox", { name: "Event" });
    await expect.element(field).toHaveValue("chantier.termine");
    await field.click();
    await expect.element(screen.getByRole("option", { name: /chantier.termine/ })).toBeVisible();
    await expect.element(screen.getByRole("option", { name: /facture.validee/ })).toBeVisible();
    await expect.element(screen.getByRole("option", { name: /Heures saisies/ })).toBeVisible();
  });

  it("keeps what holds the words typed, accents and case aside, and picks it", async () => {
    const picked: string[] = [];
    const screen = await render(<Events onPick={(value) => picked.push(value)} />);
    const field = screen.getByRole("combobox", { name: "Event" });
    await field.click();
    await userEvent.keyboard("HEURES");
    await expect.element(screen.getByRole("option", { name: /facture/ })).not.toBeInTheDocument();
    await screen.getByRole("option", { name: /Heures saisies/ }).click();
    expect(picked).toEqual(["heures.saisies"]);
    await expect.element(field).toHaveValue("Heures saisies");
  });

  it("says when nothing matches, and puts the choice back when left", async () => {
    const screen = await render(<Events />);
    const field = screen.getByRole("combobox", { name: "Event" });
    await field.click();
    await userEvent.keyboard("zzz");
    await expect.element(screen.getByText("Rien ne correspond à « zzz ».")).toBeVisible();
    // Left with the Tab key, nothing picked: the choice comes back.
    await userEvent.tab();
    await expect.element(field).toHaveValue("chantier.termine");
  });

  it("is chosen from with the keys alone", async () => {
    const screen = await render(<Events />);
    await screen.getByRole("combobox", { name: "Event" }).click();
    await userEvent.keyboard("fact{Enter}");
    await expect
      .element(screen.getByRole("combobox", { name: "Event" }))
      .toHaveValue("facture.validee");
  });

  it("wraps a long label instead of cutting it, so names that start alike can be told apart", async () => {
    const start = "Equipe de maintenance des installations du site de production nord, ";
    const screen = await render(
      <Combobox
        aria-label="Group"
        options={[
          { value: "a", label: `${start}atelier A` },
          { value: "b", label: `${start}atelier B` },
        ]}
        value=""
        onValueChange={() => undefined}
      />,
    );
    await screen.getByRole("combobox", { name: "Group" }).click();
    const option = screen.getByRole("option", { name: /atelier B/ });
    await expect.element(option).toBeVisible();
    const node = option.element();
    // Cut text overflows its box (`scrollWidth` past `clientWidth`) or hides its end; wrapped, it
    // all fits in a taller one.
    expect(node.scrollWidth).toBeLessThanOrEqual(node.clientWidth);
    expect(node.textContent).toContain("atelier B");
    expect(node.getBoundingClientRect().height).toBeGreaterThan(40);
  });
});
