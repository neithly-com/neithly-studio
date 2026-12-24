// The settings and the documentation of a workflow (V2-workflow-reglages).
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { page as browser, userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { setPreferences } from "#src/lib/preferences";
import { project } from "#src/test-fixtures";
import { giveUpDraft, pick, renderApp } from "#src/testing";
import {
  asCode,
  AT,
  BILL_ORDER,
  CHARGE,
  CHARGE_ORDER,
  HEAD,
  INDEXED,
  LEGACY_SYNC,
  PAY,
  PAY_ORDER,
  REFUND_ORDER,
  SHIP_ORDER,
  SOON,
  TEXT,
  WATCH_ORDER,
  cellText,
  code,
  formatStatus,
  formats,
  holdFormat,
  indexOf,
  keepDrafts,
  open,
  pause,
  saves,
  served,
  staleDraft,
  worker,
} from "#src/visual-edit/fixtures";

// The writer as it is, each of its functions a spy: a test makes it throw once.
vi.mock("@repo/element-index", { spy: true });

describe("the settings and the documentation of a workflow (V2-workflow-reglages)", () => {
  it("starts it with another event of its application: the trigger, its input and its import follow", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    // It says the form its file follows.
    await expect
      .element(screen.getByText(/s'écrivent dans @Workflow\(…\), la forme que suit pay-order/))
      .toBeVisible();
    const event = screen.getByRole("combobox", { name: "Événement" });
    await expect.element(event).toHaveValue("order.paid");
    // Its input is the event's: read only here, its fields in a table.
    const fields = screen.getByRole("table", { name: "Champs de l'entrée" });
    const names = () =>
      [...fields.element().querySelectorAll("tbody tr")].map((row) => row.textContent);
    await expect.poll(names, SOON).toEqual(["order_id", "amount"]);

    await pick(event, "order.shipped");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('trigger: { type: "event", event: orderShippedEvent.name },');
    expect(formats.at(-1)).toContain("input: orderShippedEvent.schema,");
    expect(formats.at(-1)).toContain("type Input = z.output<typeof orderShippedEvent.schema>;");
    expect(formats.at(-1)).toContain(
      'import { orderShippedEvent } from "#src/orders/events/order-shipped.event";',
    );
    expect(formats.at(-1)).not.toContain("orderPaidEvent");
    // The editor takes it, the draft is saved, and the tab reads the code again: the fields of
    // the input are those of the new event, which no choice shown at once would give.
    await expect.poll(code, SOON).toContain("event: orderShippedEvent.name");
    await expect.poll(() => saves.at(-1), SOON).toContain("orderShippedEvent.schema");
    await expect.poll(names, SOON).toEqual(["order_id"]);
    await expect.element(event).toHaveValue("order.shipped");
  });

  it("shows each field of its own input: its type, whether a list or left out, its constraints (G3)", async () => {
    served.chargeOrder = CHARGE.replace(
      'import { Step } from "@repo/workflow";',
      `import { Step } from "@repo/workflow";
import { z } from "zod";

const chargeInput = z
  .object({
    order_id: z.uuid(),
    amount_cents: z.int().positive().max(500),
    note: z.string().min(3).max(80).optional(),
    lines: z
      .array(z.object({ sku: z.string().regex(/^[A-Z]{3}$/), quantity: z.int().min(1) }))
      .min(2),
    priority: z.enum(["low", "high", "urgent"]),
    day: z.iso.date().refine(isWorkday),
    meta: z.record(z.string(), z.string()),
  })
  .refine((input) => input.lines.length < 100);`,
    ).replace(
      'route: { method: "POST", path: "/charge" },',
      'route: { method: "POST", path: "/charge" },\n  input: chargeInput,',
    );
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const fields = screen.getByRole("table", { name: "Champs de l'entrée" });
    // Each row as its cells read, its field's controls as they stand: the constraints one by one.
    const rows = () =>
      [...fields.element().querySelectorAll("tbody tr")].map((row) =>
        [...row.querySelectorAll("th, td")]
          .slice(0, 5)
          .map((cell, index) =>
            index === 4
              ? [...cell.querySelectorAll("li")].map((chip) => chip.textContent)
              : cellText(cell),
          ),
      );
    await expect
      .poll(
        () => [...fields.element().querySelectorAll("thead th")].map((th) => th.textContent),
        SOON,
      )
      .toEqual([
        "Champ",
        "Type",
        "Tableau",
        "Facultatif",
        "Contraintes",
        "Documentation",
        "Retirer",
      ]);
    expect(rows()).toEqual([
      // An uuid and an integer said by their type, as a column says them (J15).
      ["order_id", "uuid", "non", "non", []],
      ["amount_cents", "entier", "non", "non", ["> 0", "≤ 500"]],
      ["note", "texte", "non", "oui", ["3–80 car."]],
      ["lines", "objet", "oui", "non", ["2 éléments min."]],
      // The fields of its objects, under its path.
      ["lines[].sku", "texte", "non", "non", ["motif"]],
      ["lines[].quantity", "entier", "non", "non", ["≥ 1"]],
      ["priority", "liste · 3 valeurs", "non", "non", []],
      // A day is a date to the table, as its menu writes one (J14).
      ["day", "date", "non", "non", ["code : isWorkday"]],
      // What the reader does not read: its zod says what it is.
      ["meta", "z.record(z.string(), z.string())", "non", "non", []],
    ]);
    // A chip that names code shows it on hover.
    await expect.element(fields.getByText("motif")).toHaveAttribute("title", "/^[A-Z]{3}$/");
    await expect
      .element(fields.getByText("code : isWorkday"))
      .toHaveAttribute("title", ".refine(isWorkday)");
    // A rule on all of them, under the table: its check, which changes there.
    const whole = screen.getByRole("group", { name: "Contraintes sur l'ensemble · 1" });
    await expect
      .element(whole.getByRole("textbox", { name: "Vérification" }))
      .toHaveValue("(input) => input.lines.length < 100");
    // Its fields are added in the table too; nothing is written by reading them.
    await expect
      .element(
        screen
          .getByRole("region", { name: "Entrée" })
          .getByRole("button", { name: "Ajouter un champ" }),
      )
      .toBeVisible();
    expect(served.formatRequests).toBe(0);
  });

  /** The charge with an input of its own whose schema holds `shape`, at its Réglages tab. */
  const chargeWith = async (shape: string) => {
    served.chargeOrder = CHARGE.replace(
      'import { Step } from "@repo/workflow";',
      `import { Step } from "@repo/workflow";
import { z } from "zod";

const chargeInput = z.object({
${shape}
});`,
    ).replace(
      'route: { method: "POST", path: "/charge" },',
      'route: { method: "POST", path: "/charge" },\n  input: chargeInput,',
    );
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    return { screen, fields: screen.getByRole("table", { name: "Champs de l'entrée" }) };
  };

  it("writes the constraints of a number of its own input from its popover, a message kept (G3)", async () => {
    const { screen, fields } = await chargeWith(
      '  amount_cents: z.int().positive().max(500, "Trop cher"),',
    );
    await fields.getByRole("button", { name: "Contraintes de amount_cents" }).click();
    const popover = screen.getByRole("dialog", { name: "Contraintes · amount_cents" });
    // As the code says it: a strict bound reads as its value, and says it.
    await expect.element(popover.getByRole("textbox", { name: "Minimum" })).toHaveValue("0");
    await expect.element(popover.getByText("Exclu (>)")).toBeVisible();
    await expect.element(popover.getByRole("checkbox", { name: "Entier" })).toBeChecked();
    await expect
      .element(popover.getByText('Dans le code : z.int().positive().max(500, "Trop cher")'))
      .toBeVisible();

    // A bound changed: its value only, its message stays; the popover reads the code again.
    await popover.getByRole("textbox", { name: "Maximum" }).fill("600");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('amount_cents: z.int().positive().max(600, "Trop cher"),');
    await expect
      .element(popover.getByText('Dans le code : z.int().positive().max(600, "Trop cher")'), SOON)
      .toBeVisible();
    await expect.element(fields.getByText("≤ 600")).toBeVisible();

    // A step added, then no longer whole: a number, in zod 4's words.
    await popover.getByRole("textbox", { name: "Multiple de" }).fill("5");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('amount_cents: z.int().positive().max(600, "Trop cher").multipleOf(5),');
    await expect.element(fields.getByText("multiple de 5"), SOON).toBeVisible();
    await popover.getByRole("checkbox", { name: "Entier" }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('amount_cents: z.number().positive().max(600, "Trop cher").multipleOf(5),');
    await expect.element(popover.getByRole("checkbox", { name: "Entier" }), SOON).not.toBeChecked();
    // As typing does: saved as a draft a moment later.
    await expect.poll(() => saves.at(-1), SOON).toContain("z.number().positive()");
  });

  // Typed one after the other, the second bound left with the field as it was before the first
  // was written, and was refused: « Ce champ n'est plus dans le code » (test of 2026-12-13, J24).
  it("writes two bounds typed one after the other, the second over the first (J24)", async () => {
    const { screen, fields } = await chargeWith("  hours: z.number(),");
    await fields.getByRole("button", { name: "Contraintes de hours" }).click();
    const popover = screen.getByRole("dialog", { name: "Contraintes · hours" });
    // The first still on its way when the second is typed.
    const release = holdFormat();
    await popover.getByRole("textbox", { name: "Minimum" }).fill("0,25");
    await popover.getByRole("textbox", { name: "Maximum" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    await popover.getByRole("textbox", { name: "Maximum" }).fill("12");
    await userEvent.keyboard("{Tab}");
    release();
    await expect.poll(() => formats.at(-1), SOON).toContain("hours: z.number().min(0.25).max(12),");
    expect(formats).toHaveLength(2);
    await expect
      .element(popover.getByText("Dans le code : z.number().min(0.25).max(12)"), SOON)
      .toBeVisible();
    expect(
      popover.getByText("Ce champ n'est plus dans le code : il a changé depuis.").query(),
    ).toBeNull();
  });

  it("writes the length, the format and the pattern of a text, and the elements of a list (G3)", async () => {
    const { screen, fields } = await chargeWith(`  note: z.string().optional(),
  tags: z.array(z.string()).min(1),`);
    await fields.getByRole("button", { name: "Contraintes de note" }).click();
    const note = screen.getByRole("dialog", { name: "Contraintes · note" });
    const max = note.getByRole("textbox", { name: "Longueur max." });
    await max.fill("80");
    await expect.element(max).toHaveValue("80");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain("note: z.string().max(80).optional(),");
    await note.getByRole("combobox", { name: "Format" }).selectOptions("Email");
    await expect.poll(() => formats.at(-1), SOON).toContain("note: z.email().max(80).optional(),");
    // The pattern belongs to the custom format (#534): a standard one shows none.
    expect(note.getByRole("textbox", { name: "Motif" }).elements()).toHaveLength(0);
    // « Personnalisé » takes the format off only when the field is read with one: the code read
    // again after the write of the format is awaited, or the choice finds none to take off.
    await expect
      .element(note.getByText("Dans le code : z.email().max(80).optional()"), SOON)
      .toBeVisible();
    await note.getByRole("combobox", { name: "Format" }).selectOptions("Personnalisé");
    await expect.poll(() => formats.at(-1), SOON).toContain("note: z.string().max(80).optional(),");
    // Typed without its slashes, the pattern gets them.
    const pattern = note.getByRole("textbox", { name: "Motif" });
    // The write of the format is still on its way: the field is read only until it lands, and the
    // code read again after it puts back what is typed in the meantime.
    await expect.element(pattern).not.toHaveAttribute("readonly");
    await expect
      .element(note.getByText("Dans le code : z.string().max(80).optional()"), SOON)
      .toBeVisible();
    await pattern.fill("^[a-z.@]+$");
    await expect.element(pattern).toHaveValue("^[a-z.@]+$");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("note: z.string().max(80).regex(/^[a-z.@]+$/).optional(),");
    await expect
      .element(fields.getByRole("row", { name: /^note/ }).getByText("motif"), SOON)
      .toBeVisible();
    await userEvent.keyboard("{Escape}");

    await fields.getByRole("button", { name: "Contraintes de tags" }).click();
    const tags = screen.getByRole("dialog", { name: "Contraintes · tags" });
    await expect.element(tags.getByRole("textbox", { name: "Éléments min." })).toHaveValue("1");
    const most = tags.getByRole("textbox", { name: "Éléments max." });
    await expect.element(most).not.toHaveAttribute("readonly");
    await most.fill("5");
    await expect.element(most).toHaveValue("5");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("tags: z.array(z.string()).min(1).max(5),");
    await expect.element(fields.getByText("1–5 éléments"), SOON).toBeVisible();
  });

  it("adds and takes away the values of a list of values (G3)", async () => {
    const { screen, fields } = await chargeWith('  priority: z.enum(["low", "high"]),');
    await fields.getByRole("button", { name: "Contraintes de priority" }).click();
    const popover = screen.getByRole("dialog", { name: "Contraintes · priority" });
    await popover.getByRole("textbox", { name: "Ajouter une valeur" }).fill("urgent");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('priority: z.enum(["low", "high", "urgent"]),');
    // The type of the field says its count, as the option its list has chosen.
    await expect
      .poll(
        () =>
          (
            fields
              .getByRole("combobox", { name: "Type de priority" })
              .element() as HTMLSelectElement
          ).selectedOptions[0]?.textContent,
        SOON,
      )
      .toBe("liste · 3 valeurs");
    await popover.getByRole("button", { name: "Retirer low" }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('priority: z.enum(["high", "urgent"]),');
    // A value the list has already is said, and nothing is written.
    const written = formats.length;
    await popover.getByRole("textbox", { name: "Ajouter une valeur" }).fill("high");
    await userEvent.keyboard("{Enter}");
    await expect.element(popover.getByText("Chaque valeur de la liste est unique.")).toBeVisible();
    expect(formats).toHaveLength(written);
  });

  it("writes « Sans doublon » on a list of texts and takes it off, and on no list of objects (G3)", async () => {
    const { screen, fields } = await chargeWith(`  tags: z.array(z.string()).min(1),
  lines: z.array(z.object({ sku: z.string() })),`);
    await fields.getByRole("button", { name: "Contraintes de tags" }).click();
    const tags = screen.getByRole("dialog", { name: "Contraintes · tags" });
    await tags.getByRole("checkbox", { name: "Sans doublon" }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain(
        'tags: z.array(z.string()).min(1).refine((items) => new Set(items).size === items.length, "Expected no duplicates"),',
      );
    await expect
      .element(fields.getByRole("row", { name: /^tags/ }).getByText("sans doublon"), SOON)
      .toBeVisible();
    await expect.element(tags.getByRole("checkbox", { name: "Sans doublon" })).toBeChecked();
    await tags.getByRole("checkbox", { name: "Sans doublon" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("tags: z.array(z.string()).min(1),");
    await expect
      .element(fields.getByRole("row", { name: /^tags/ }).getByText("sans doublon"), SOON)
      .not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    // Two objects are two to `new Set`, whatever they hold: the list has its bounds only.
    await fields.getByRole("button", { name: "Contraintes de lines" }).click();
    const lines = screen.getByRole("dialog", { name: "Contraintes · lines" });
    await expect.element(lines.getByRole("textbox", { name: "Éléments min." })).toBeVisible();
    await expect
      .element(lines.getByRole("checkbox", { name: "Sans doublon" }))
      .not.toBeInTheDocument();
  });

  it("bounds a date after and before a day or a moment, and says a date it cannot write (G3)", async () => {
    const { screen, fields } = await chargeWith("  ship_on: z.date(),");
    await fields.getByRole("button", { name: "Contraintes de ship_on" }).click();
    const popover = screen.getByRole("dialog", { name: "Contraintes · ship_on" });
    await popover.getByRole("textbox", { name: "Après" }).fill("2026-01-01");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('ship_on: z.date().min(new Date("2026-01-01")),');
    await expect.element(fields.getByText("≥ 2026-01-01"), SOON).toBeVisible();

    // Said in the popover, and nothing written.
    const written = formats.length;
    await popover.getByRole("textbox", { name: "Avant" }).fill("2025-12-31");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(popover.getByText("La date « Après » dépasse la date « Avant »."), SOON)
      .toBeVisible();
    await popover.getByRole("textbox", { name: "Avant" }).fill("31/12/2026");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(popover.getByText("Une date s'écrit 2026-01-31, ou 2026-01-31T09:00:00Z."), SOON)
      .toBeVisible();
    expect(formats).toHaveLength(written);

    await popover.getByRole("textbox", { name: "Avant" }).fill("2026-12-31T18:00:00Z");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain(
        'ship_on: z.date().min(new Date("2026-01-01")).max(new Date("2026-12-31T18:00:00Z")),',
      );
    await expect.element(fields.getByText("≤ 2026-12-31T18:00:00Z"), SOON).toBeVisible();
  });

  it("says why a constraint cannot be written, and writes nothing (G3)", async () => {
    const { screen, fields } = await chargeWith(`  amount_cents: z.int().min(1).max(500),
  gift: z.boolean(),
  meta: z.record(z.string(), z.string()),`);
    await fields.getByRole("button", { name: "Contraintes de amount_cents" }).click();
    const popover = screen.getByRole("dialog", { name: "Contraintes · amount_cents" });
    await popover.getByRole("textbox", { name: "Minimum" }).fill("900");
    await userEvent.keyboard("{Enter}");
    await expect.element(popover.getByText("Le minimum dépasse le maximum.")).toBeVisible();
    await popover.getByRole("textbox", { name: "Maximum" }).fill("cent");
    await userEvent.keyboard("{Enter}");
    await expect.element(popover.getByText("Une contrainte se donne par un nombre.")).toBeVisible();
    expect(served.formatRequests).toBe(0);
    // A field the reader does not read has no button; a boolean has one, for its rules in code.
    expect(
      fields
        .getByRole("button", { name: /^Contraintes de/ })
        .elements()
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Contraintes de amount_cents", "Contraintes de gift"]);
  });

  it("changes the check and the message of a rule in code in its place, and takes it off (G3)", async () => {
    const { screen, fields } =
      await chargeWith(`  day: z.iso.date().refine(isWorkday, "Un jour ouvré"),
  name: z.string().trim(),`);
    await fields.getByRole("button", { name: "Contraintes de day" }).click();
    const popover = screen.getByRole("dialog", { name: "Contraintes · day" });
    const rule = popover.getByRole("group", { name: "Contrainte 1 · isWorkday" });
    const check = rule.getByRole("textbox", { name: "Vérification" });
    await expect.element(check).toHaveValue("isWorkday");
    await expect
      .element(rule.getByRole("textbox", { name: "Message" }))
      .toHaveValue("Un jour ouvré");

    // Its check changed on Entrée: its message stays, the focus where it was.
    await check.fill("(day) => isWorkday(day)");
    await expect.element(check).toHaveValue("(day) => isWorkday(day)");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('day: z.iso.date().refine((day) => isWorkday(day), "Un jour ouvré"),');
    // Named by its method now: its check is no name.
    const changed = popover.getByRole("group", { name: "Contrainte 1 · refine" });
    await expect
      .element(changed.getByRole("textbox", { name: "Vérification" }), SOON)
      .toHaveFocus();

    // Its message changed, then emptied: zod says its own.
    const message = changed.getByRole("textbox", { name: "Message" });
    await expect.element(message).not.toHaveAttribute("readonly");
    await message.fill("Un jour de semaine");
    await expect.element(message).toHaveValue("Un jour de semaine");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('day: z.iso.date().refine((day) => isWorkday(day), "Un jour de semaine"),');
    // Emptied again until the code is read back: a draft typed before that re-read is reset (G3).
    await expect
      .poll(async () => {
        await message.fill("");
        await userEvent.keyboard("{Enter}");
        return formats.at(-1);
      }, SOON)
      .toContain("day: z.iso.date().refine((day) => isWorkday(day)),");
    await expect.element(message, SOON).toHaveAttribute("placeholder", "Invalid input");

    // Taken off: its chip goes with it.
    await changed.getByRole("button", { name: "Retirer la contrainte 1" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("day: z.iso.date(),");
    await expect
      .element(popover.getByRole("group", { name: /^Contrainte 1/ }), SOON)
      .not.toBeInTheDocument();
    await expect.element(fields.getByText("code : refine")).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    // A rule that changes the value reads as its code: it changes in the Code view.
    await fields.getByRole("button", { name: "Contraintes de name" }).click();
    const name = screen.getByRole("dialog", { name: "Contraintes · name" });
    const trim = name.getByRole("group", { name: "Contrainte 1 · trim" });
    await expect.element(trim.getByText(".trim()")).toBeVisible();
    await expect.element(trim.getByText("Elle se change dans la vue Code.")).toBeVisible();
    expect(trim.getByRole("textbox").elements()).toHaveLength(0);
    expect(trim.getByRole("button").elements()).toHaveLength(0);
  });

  it("adds a rule in code to a field from its popover, and one on all the fields (G3)", async () => {
    const { screen, fields } = await chargeWith(`  gift: z.boolean(),
  from: z.date(),
  to: z.date(),`);
    await fields.getByRole("button", { name: "Contraintes de gift" }).click();
    const popover = screen.getByRole("dialog", { name: "Contraintes · gift" });
    const add = popover.getByRole("button", { name: "Contrainte en code" });
    // Échap gives the new rule up, and only it: the popover stays, nothing is written.
    // One click makes the block with its two fields (R25): no field to open first.
    await add.click();
    const block = popover.getByRole("group", { name: "Nouvelle contrainte en code" });
    const check = block.getByRole("textbox", { name: "Vérification" });
    await expect.element(check).toHaveFocus();
    await expect.element(block.getByRole("textbox", { name: "Message" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(block).not.toBeInTheDocument();
    await expect.element(add).toHaveFocus();
    expect(served.formatRequests).toBe(0);

    // A block left empty writes nothing: the code stays as it is.
    await add.click();
    await block.getByRole("textbox", { name: "Message" }).fill("Seul");
    await userEvent.keyboard("{Enter}");
    expect(served.formatRequests).toBe(0);
    await block.getByRole("button", { name: "Abandonner la nouvelle contrainte" }).click();
    await expect.element(block).not.toBeInTheDocument();

    // Written on Entrée, as the body of a function of value; the focus back on the button.
    await add.click();
    await check.fill("value");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("gift: z.boolean().refine((value) => value),");
    const rule = popover.getByRole("group", { name: "Contrainte 1 · refine" });
    // Shown without its `(value) =>`.
    await expect
      .element(rule.getByRole("textbox", { name: "Vérification" }), SOON)
      .toHaveValue("value");
    await expect.element(add).toHaveFocus();
    // Its message, given after.
    await rule.getByRole("textbox", { name: "Message" }).fill("Un cadeau seulement");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('gift: z.boolean().refine((value) => value, "Un cadeau seulement"),');
    await expect.element(fields.getByText("code : refine"), SOON).toBeVisible();
    // Read again, the message is what the code says: Échap closes the popover. Before, it would put
    // the message back.
    await expect.poll(() => saves.at(-1), SOON).toContain('"Un cadeau seulement"');
    await userEvent.keyboard("{Escape}");
    await expect.element(popover).not.toBeInTheDocument();

    // On all the fields: under the table, after the schema.
    const whole = screen.getByRole("group", { name: "Contraintes sur l'ensemble" });
    await whole.getByRole("button", { name: "Contrainte sur l'ensemble" }).click();
    const all = whole.getByRole("group", { name: "Nouvelle contrainte sur l'ensemble" });
    // Its check completes value, then the fields of the schema.
    await all.getByRole("textbox", { name: "Vérification" }).fill("value.");
    await expect.element(screen.getByRole("option", { name: "from", exact: true })).toBeVisible();
    await screen.getByRole("option", { name: "to", exact: true }).click();
    await all.getByRole("textbox", { name: "Vérification" }).fill("value.to > value.from");
    await all.getByRole("textbox", { name: "Message" }).fill("La fin suit le début");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('}).refine((value) => value.to > value.from, "La fin suit le début");');
    await expect
      .element(
        screen
          .getByRole("group", { name: "Contraintes sur l'ensemble · 1" })
          .getByRole("textbox", { name: "Vérification" }),
        SOON,
      )
      .toHaveValue("value.to > value.from");
  });

  it("says why a rule in code cannot be written, and writes nothing (G3)", async () => {
    const { screen, fields } = await chargeWith(
      '  day: z.iso.date().refine(isWorkday, { message: "Ouvré" }),',
    );
    await fields.getByRole("button", { name: "Contraintes de day" }).click();
    const popover = screen.getByRole("dialog", { name: "Contraintes · day" });
    const rule = popover.getByRole("group", { name: "Contrainte 1 · isWorkday" });
    // A message in code reads as its code: it changes in the Code view.
    await expect.element(rule.getByText('{ message: "Ouvré" }')).toBeVisible();
    expect(rule.getByRole("textbox", { name: "Message" }).elements()).toHaveLength(0);

    const check = rule.getByRole("textbox", { name: "Vérification" });
    await check.fill("isWorkday)");
    await userEvent.keyboard("{Enter}");
    await expect.element(rule.getByText("Cette règle : l'expression ne se lit pas.")).toBeVisible();
    // The first Échap puts the check back, and the popover stays.
    await userEvent.keyboard("{Escape}");
    await expect.element(check).toHaveValue("isWorkday");
    await expect
      .element(rule.getByText("Cette règle : l'expression ne se lit pas."))
      .not.toBeInTheDocument();
    await expect.element(popover).toBeVisible();

    // A new rule that is no expression: said, its field kept to be corrected.
    await popover.getByRole("button", { name: "Contrainte en code" }).click();
    const added = popover
      .getByRole("group", { name: "Nouvelle contrainte en code" })
      .getByRole("textbox", { name: "Vérification" });
    await added.fill("a; b");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(popover.getByText("Cette règle : l'expression ne se lit pas."))
      .toBeVisible();
    await expect.element(added).toHaveValue("a; b");
    expect(served.formatRequests).toBe(0);
  });

  it("renames, types, makes a list or optional, and takes off a field of its own input (G3)", async () => {
    const { fields } = await chargeWith(`  amount: z.int().min(1),
  note: z.string().max(80),`);
    // Renamed when its field is left or on Entrée: the key only, the focus where it was.
    const name = fields.getByRole("textbox", { name: "Nom du champ 1" });
    await name.fill("amount_cents");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain("amount_cents: z.int().min(1),");
    await expect.element(name, SOON).toHaveValue("amount_cents");
    await expect.element(name).toHaveFocus();

    // Another type: its constructor, the constraints of the old one gone.
    await fields.getByRole("combobox", { name: "Type de note" }).selectOptions("nombre");
    await expect.poll(() => formats.at(-1), SOON).toContain("note: z.number(),");
    await expect
      .element(fields.getByRole("combobox", { name: "Type de note" }), SOON)
      .toHaveValue("number");
    // A list, then one that may be left out: after its constraints, before nothing else.
    await fields.getByRole("checkbox", { name: "note : tableau" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("note: z.number().array(),");
    await fields.getByRole("checkbox", { name: "amount_cents facultatif" }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("amount_cents: z.int().min(1).optional(),");
    await expect
      .element(fields.getByRole("checkbox", { name: "note : tableau" }), SOON)
      .toBeChecked();

    // Taken off, with its line.
    await fields.getByRole("button", { name: "Retirer le champ note" }).click();
    await expect.poll(() => formats.at(-1), SOON).not.toContain("note:");
    await expect.poll(() => fields.element().querySelectorAll("tbody tr").length, SOON).toBe(1);
    // As typing does: saved as the draft a moment later.
    await expect
      .poll(() => saves.at(-1), SOON)
      .toContain("amount_cents: z.int().min(1).optional(),");
  });

  it("gives a field the type « date », a day as JSON sends it, read again as a date (J14)", async () => {
    const { fields } = await chargeWith("  jour: z.string(),");
    const type = fields.getByRole("combobox", { name: "Type de jour" });
    await type.selectOptions("date");
    // Not z.date(): a request is JSON, which has no Date, and every one was refused.
    await expect.poll(() => formats.at(-1), SOON).toContain("jour: z.iso.date(),");
    await expect.element(type, SOON).toHaveValue("date");
    // The type says it: no chip « date » besides.
    const row = fields.element().querySelector("tbody tr");
    expect([...(row?.querySelectorAll("li") ?? [])].map((chip) => chip.textContent)).toEqual([]);
  });

  // A column, an input and a new event's payload had three lists of types: an uuid was a
  // column's, not an input's, though `chantier_id` is one (test of 2026-12-13, J15).
  it("offers the types of the one list, and says an uuid or an integer by its type, not a chip (J15)", async () => {
    const { fields } = await chargeWith(`  chantier_id: z.string(),
  heures: z.number().int().min(1),`);
    const type = fields.getByRole("combobox", { name: "Type de chantier_id" });
    expect(
      [...(type.element() as HTMLSelectElement).options].map((option) => option.textContent),
    ).toEqual([
      "texte",
      "entier",
      "nombre",
      "booléen",
      "uuid",
      "date",
      "date et heure",
      "liste de choix",
      "objet",
    ]);
    // A whole number is an integer: its type says it, its bounds stay chips.
    await expect
      .element(fields.getByRole("combobox", { name: "Type de heures" }))
      .toHaveValue("int");
    const chips = () =>
      [...fields.element().querySelectorAll("tbody tr")].map((row) =>
        [...row.querySelectorAll("li")].map((chip) => chip.textContent),
      );
    expect(chips()).toEqual([[], ["≥ 1"]]);

    await type.selectOptions("uuid");
    await expect.poll(() => formats.at(-1), SOON).toContain("chantier_id: z.uuid(),");
    await expect.element(type, SOON).toHaveValue("uuid");
    expect(chips()).toEqual([[], ["≥ 1"]]);
  });

  it("adds a field named to be typed over, and makes a list of values of its first value (G3)", async () => {
    const { screen, fields } = await chargeWith("  amount: z.int(),");
    await screen.getByRole("button", { name: "Ajouter un champ" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("field: z.string(),");
    // Its name chosen in its field, which has the focus: what is typed replaces it.
    const name = fields.getByRole("textbox", { name: "Nom du champ 2" });
    await expect.element(name, SOON).toHaveFocus();
    await userEvent.keyboard("status{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain("status: z.string(),");

    // A list of values is written with its first value, asked first.
    const written = formats.length;
    const type = fields.getByRole("combobox", { name: "Type de status" });
    await type.selectOptions("liste de choix");
    const first = fields.getByRole("textbox", { name: "Première valeur de status" });
    await expect.element(first).toHaveFocus();
    expect(formats).toHaveLength(written);
    await userEvent.keyboard("paid{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain('status: z.enum(["paid"]),');
    await expect.element(first, SOON).not.toBeInTheDocument();
    await expect
      .poll(() => (type.element() as HTMLSelectElement).selectedOptions[0]?.textContent, SOON)
      .toBe("liste · 1 valeur");

    // Asked and let go: nothing is written, and the type is the field's again.
    const amount = fields.getByRole("combobox", { name: "Type de amount" });
    await amount.selectOptions("liste de choix");
    await fields.getByRole("button", { name: "Annuler la liste" }).click();
    await expect.element(amount).toHaveValue("int");
    expect(formats.at(-1)).toContain("amount: z.int(),");
  });

  it("keeps the names typed in fields added one right after the other (G18)", async () => {
    const { screen, fields } = await chargeWith("  amount: z.int(),");
    const add = screen.getByRole("button", { name: "Ajouter un champ" });
    // Not waited for between clicks, as a person adding four fields at once does.
    await add.click();
    await add.click();
    await add.click();
    await expect.poll(() => fields.element().querySelectorAll("tbody tr").length, SOON).toBe(4);
    const names = ["status", "label", "total"];
    for (const [index, next] of names.entries()) {
      await fields.getByRole("textbox", { name: `Nom du champ ${index + 2}` }).fill(next);
      await userEvent.keyboard("{Enter}");
    }
    await expect
      .poll(() => formats.at(-1), SOON)
      .toMatch(
        /amount: z\.int\(\),[\s\S]*status: z\.string\(\),[\s\S]*label: z\.string\(\),[\s\S]*total: z\.string\(\),/,
      );
    expect(formats.at(-1)).not.toContain("field");
    const shown = () =>
      [...fields.element().querySelectorAll<HTMLInputElement>("tbody tr th input")].map(
        (input) => input.value,
      );
    await expect.poll(shown, SOON).toEqual(["amount", "status", "label", "total"]);
  });

  it("says under its row why a field cannot change, and writes nothing (G3)", async () => {
    const { fields } = await chargeWith(`  amount: z.int().default(1),
  note: z.string(),`);
    await fields.getByRole("textbox", { name: "Nom du champ 2" }).fill("amount");
    await userEvent.keyboard("{Enter}");
    await expect.element(fields.getByText("Ce schéma a déjà un champ amount."), SOON).toBeVisible();
    await expect
      .element(fields.getByRole("textbox", { name: "Nom du champ 2" }))
      .toHaveAccessibleDescription("Ce schéma a déjà un champ amount.");
    await fields.getByRole("checkbox", { name: "amount facultatif" }).click();
    await expect
      .element(
        fields.getByText(
          "Ce champ a une valeur par défaut : il reste facultatif tant qu'elle est là.",
        ),
        SOON,
      )
      .toBeVisible();
    await expect
      .element(fields.getByRole("checkbox", { name: "amount facultatif" }), SOON)
      .toBeChecked();
    await fields.getByRole("combobox", { name: "Type de amount" }).selectOptions("texte");
    await expect
      .element(
        fields.getByText("Ce champ a une valeur par défaut : il se change dans la vue Code."),
        SOON,
      )
      .toBeVisible();
    expect(served.formatRequests).toBe(0);
  });

  it("shows the fields of the event that starts it with their type and constraints, when the index read its schema", async () => {
    const at = { from: 0, to: 10, line: 1, endLine: 1 };
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf(
          INDEXED.map((element) =>
            element.kind === "event" && element.name === "order.paid"
              ? {
                  ...element,
                  schema: {
                    fields: [
                      { name: "order_id", type: "text", format: "uuid", code: "z.uuid()", at },
                      {
                        name: "amount",
                        type: "number",
                        int: true,
                        min: { value: 0, exclusive: true },
                        code: "z.int().positive()",
                        at,
                      },
                    ],
                  },
                }
              : element,
          ),
        ),
      ),
    );
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const fields = screen.getByRole("table", { name: "Champs de l'entrée" });
    const rows = () =>
      [...fields.element().querySelectorAll("tbody tr")].map((row) => [
        ...[...row.querySelectorAll("th, td")].slice(0, 4).map((cell) => cell.textContent),
        [...row.querySelectorAll("li")].map((chip) => chip.textContent),
      ]);
    await expect.poll(rows, SOON).toEqual([
      ["order_id", "uuid", "non", "non", []],
      ["amount", "entier", "non", "non", ["> 0"]],
    ]);
    // Read only here: they change in the event's file.
    await expect
      .poll(() => screen.getByRole("region", { name: "Entrée" }).element().textContent, SOON)
      .toContain("ses champs se changent dans son fichier");
  });

  it("shows the documentation of the fields of the event that starts it, read only (G3)", async () => {
    const at = { from: 0, to: 10, line: 1, endLine: 1 };
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf(
          INDEXED.map((element) =>
            element.kind === "event" && element.name === "order.paid"
              ? {
                  ...element,
                  schema: {
                    fields: [
                      {
                        name: "order_id",
                        type: "text",
                        format: "uuid",
                        description: "La commande payée\nune fois",
                        code: 'z.uuid().describe("…")',
                        at,
                      },
                      { name: "amount", type: "number", code: "z.number()", at },
                    ],
                  },
                }
              : element,
          ),
        ),
      ),
    );
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const fields = screen.getByRole("table", { name: "Champs de l'entrée" });
    // A column of its own once a field has some; the button of those that have one only.
    await expect
      .poll(
        () => [...fields.element().querySelectorAll("thead th")].map((th) => th.textContent),
        SOON,
      )
      .toEqual(["Champ", "Type", "Tableau", "Facultatif", "Contraintes", "Documentation"]);
    expect(fields.getByRole("button", { name: "Documentation de amount" }).query()).toBeNull();
    await fields.getByRole("button", { name: "Documentation de order_id" }).click();
    const popover = screen.getByRole("dialog", { name: "Documentation · order_id" });
    await expect.element(popover.getByText(/^La commande payée\s+une fois$/)).toBeVisible();
    // Read only here: it changes in the event's file.
    expect(popover.getByRole("textbox").query()).toBeNull();
  });

  // The list of events is a search bar: the arrows move over its rows, and nothing is written
  // until a row is picked, with Entrée, in one write.
  it("writes an event browsed with the arrows once a row is picked, in one write", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const event = screen.getByRole("combobox", { name: "Événement" });
    await expect.element(event).toHaveValue("order.paid");
    await event.click();
    await userEvent.keyboard("{ArrowDown}");
    expect(served.formatRequests).toBe(0);
    await userEvent.keyboard("{Enter}");
    await expect.element(event).toHaveValue("order.shipped");
    await expect.poll(() => formats.at(-1), SOON).toContain("event: orderShippedEvent.name");
    expect(formats).toHaveLength(1);
    await expect.poll(() => saves.at(-1), SOON).toContain("orderShippedEvent.schema");
  });

  it("writes a setting and the documentation as written when the formatter cannot be had, what is typed next kept", async () => {
    served.formatter = "down";
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await pick(screen.getByRole("combobox", { name: "Événement" }), "order.shipped");
    await expect.poll(code, SOON).toContain("event: orderShippedEvent.name");
    expect(code()).not.toContain("// formatted");
    // A formatter that cannot be had says nothing.
    expect(formatStatus().textContent).toBe("");

    await screen.getByRole("tab", { name: "Documentation" }).click();
    const source = screen.getByRole("textbox", { name: "Source" });
    await source.click();
    await userEvent.keyboard("Payer");
    await expect.poll(code, SOON).toContain('description: "Payer",');
    await userEvent.keyboard(" la commande");
    await expect.poll(code, SOON).toContain('description: "Payer la commande",');
    expect(source.element().textContent).toContain("Payer la commande");
    expect(code()).not.toContain("// formatted");
    expect(formatStatus().textContent).toBe("");
    // Its save landed: left waiting, the pane gone would send it in the test after.
    await expect.poll(() => saves.at(-1), SOON).toContain("Payer la commande");
  });

  it("says the fields of the old event the new one has not: the code that reads them is to change", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const event = screen.getByRole("combobox", { name: "Événement" });
    await pick(event, "order.shipped");
    const lost = screen.getByText(
      "order.shipped n'a pas le champ amount de order.paid : le code de ce workflow qui le lit ne se compilera plus. Corrigez-le dans la vue Code.",
    );
    await expect.element(lost, SOON).toBeVisible();
    await expect.poll(code, SOON).toContain("event: orderShippedEvent.name");

    // Back to an event that has them all: nothing to say.
    await pick(event, "order.paid");
    await expect.poll(code, SOON).toContain("event: orderPaidEvent.name");
    await expect.poll(() => lost.query(), SOON).toBeNull();
    // Its save landed: left waiting, the pane gone would send it in the test after.
    await expect.poll(() => saves.at(-1), SOON).toContain("event: orderPaidEvent.name");
  });

  it("says the fields of the event the code was written for that a second new one has not", async () => {
    // An event that lacks amount too.
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          {
            kind: "event",
            path: "apps/api/src/orders/events/order-cancelled.event.ts",
            at: AT,
            declaredAs: "orderCancelledEvent",
            name: "order.cancelled",
            fields: ["order_id"],
          },
        ]),
      ),
    );
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const event = screen.getByRole("combobox", { name: "Événement" });
    await pick(event, "order.shipped");
    await expect
      .element(screen.getByText(/^order\.shipped n'a pas le champ amount de order\.paid/), SOON)
      .toBeVisible();
    await expect.poll(code, SOON).toContain("event: orderShippedEvent.name");

    // The code still reads amount: what it was written for is said, not what it names now.
    await pick(event, "order.cancelled");
    await expect.poll(code, SOON).toContain("event: orderCancelledEvent.name");
    const lost = screen.getByText(/^order\.cancelled n'a pas le champ amount de order\.paid/);
    await expect.element(lost, SOON).toBeVisible();

    // Back to the event it was written for: nothing to say.
    await pick(event, "order.paid");
    await expect.poll(code, SOON).toContain("event: orderPaidEvent.name");
    await expect.poll(() => lost.query(), SOON).toBeNull();
    // Its save landed: left waiting, the pane gone would send it in the test after.
    await expect.poll(() => saves.at(-1), SOON).toContain("event: orderPaidEvent.name");
  });

  it("says no more of the fields lost once the code is back on the old event, the draft given up", async () => {
    keepDrafts();
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const event = screen.getByRole("combobox", { name: "Événement" });
    await pick(event, "order.shipped");
    const lost = screen.getByText(/^order\.shipped n'a pas le champ amount/);
    await expect.element(lost, SOON).toBeVisible();
    await expect.poll(() => saves.at(-1), SOON).toContain("event: orderShippedEvent.name");

    await giveUpDraft(screen);
    await expect.poll(code, SOON).toContain("event: orderPaidEvent.name");
    await expect.element(event).toHaveValue("order.paid");
    await expect.poll(() => lost.query(), SOON).toBeNull();
  });

  it("says no more of the fields lost once Ctrl Z in the code takes the event back", async () => {
    // The code back as read: its draft is given up.
    keepDrafts();
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await pick(screen.getByRole("combobox", { name: "Événement" }), "order.shipped");
    const lost = screen.getByText(/^order\.shipped n'a pas le champ amount/);
    await expect.element(lost, SOON).toBeVisible();
    await expect.poll(code, SOON).toContain("event: orderShippedEvent.name");

    await screen.getByRole("tab", { name: "Étapes" }).click();
    await screen.getByRole("button", { name: "Code", exact: true }).click();
    await userEvent.click(document.querySelector(".cm-content")!);
    await userEvent.keyboard("{Control>}z{/Control}");
    await expect.poll(code, SOON).toContain("event: orderPaidEvent.name");
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect
      .element(screen.getByRole("combobox", { name: "Événement" }))
      .toHaveValue("order.paid");
    expect(lost.query()).toBeNull();
  });

  it("gives up the draft once a choice the switch held behind a write on its way has landed", async () => {
    const { drafts, holdDiscards } = keepDrafts();
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await screen.getByRole("textbox", { name: "Nom" }).fill("Payer");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => drafts.get(PAY_ORDER), SOON).toContain('name: "Payer",');
    // No, on its way to the formatter; yes, chosen again meanwhile, written after it.
    const release = holdFormat();
    const undoes = screen.getByRole("switch", { name: /Défaire ce qui a été fait/ });
    await undoes.click();
    await expect.poll(() => served.formatRequests, SOON).toBe(2);
    await undoes.click();
    const discard = holdDiscards();
    await giveUpDraft(screen);
    await pause(200);
    release();
    await pause(1500);
    discard();

    await expect.poll(code, SOON).toContain('name: "Payer une commande",');
    await pause(1200);
    expect(drafts.has(PAY_ORDER)).toBe(false);
    expect(code()).toContain('name: "Payer une commande",');
    expect(code()).not.toContain("rollbackOnFailure");
  });

  it("knows the event of a package that starts it, as the chart does", async () => {
    const screen = await open(BILL_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect
      .element(screen.getByRole("button", { name: /^Modifier invoice\.sent/ }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("combobox", { name: "Événement" }))
      .toHaveValue("invoice.sent");
    await expect
      .element(
        screen.getByText("Aucun champ lu dans son schéma : ouvrez son fichier pour le voir."),
      )
      .toBeVisible();
    expect(screen.getByText(/n'est pas dans l'index/).query()).toBeNull();
  });

  it("opens the event that starts it, and comes back on its settings", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await screen.getByRole("button", { name: /^Modifier order\.paid/ }).click();
    await expect
      .element(screen.getByRole("heading", { level: 1, name: "order-paid.event.ts" }), SOON)
      .toBeVisible();

    screen.router.history.back();
    await expect
      .element(screen.getByRole("heading", { level: 1, name: "pay-order.workflow.ts" }), SOON)
      .toBeVisible();
    await expect
      .element(screen.getByRole("tab", { name: "Réglages" }))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(screen.getByRole("combobox", { name: "Événement" })).toBeVisible();
  });

  it("says what the formatter said, and what a new event lacks, in regions a screen reader has before them", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const choice = screen.getByRole("combobox", { name: "Événement" });
    await expect.element(choice).toBeVisible();
    const statuses = (within: ParentNode = document) => [
      ...within.querySelectorAll<HTMLElement>('[role="status"]'),
    ];
    // The one under the event, and the one above the tabs.
    const settings = screen.getByRole("tabpanel", { name: "Réglages" }).element();
    const lacks = statuses(settings).find((status) =>
      status.parentElement?.contains(choice.element()),
    );
    const tabs = screen.getByRole("tablist", { name: "Nœuds du workflow" }).element();
    const formatted = statuses().find((status) => status.nextElementSibling === tabs.parentElement);
    // Empty, each is drawn: in the accessibility tree, what comes in it is read.
    for (const region of [lacks, formatted]) {
      expect(region).toBeDefined();
      expect(region!.textContent).toBe("");
      expect(getComputedStyle(region!).display).not.toBe("none");
    }
    // Each says what comes in that same region.
    await pick(choice, "order.shipped");
    await expect.poll(() => lacks!.textContent, SOON).toContain("n'a pas le champ amount");
    served.formatter = "invalid";
    await screen.getByRole("textbox", { name: "Nom" }).fill("Payer");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formatted!.textContent, SOON).toContain("Écrit sans mise en forme");
  });

  it("shows what the formatter said of a setting on its tab, the drawer of a step kept behind it", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    await expect.element(drawer).toBeVisible();
    await screen.getByRole("tab", { name: "Réglages" }).click();
    // Where it is said is in the page before it: a screen reader reads it as it comes.
    const live = [...document.querySelectorAll('[role="status"]')];
    served.formatter = "invalid";
    await screen.getByRole("textbox", { name: "Nom" }).fill("Expédier");
    await userEvent.keyboard("{Enter}");
    await expect.poll(code, SOON).toContain('name: "Expédier"');
    const region = formatStatus();
    await expect.poll(() => region.textContent, SOON).toMatch(/^Écrit sans mise en forme/);
    const said = region.firstElementChild as HTMLElement;
    await expect.element(said).toBeVisible();
    expect(said.getBoundingClientRect().width).toBeGreaterThan(1);
    expect(live).toContain(region);

    // An Échap typed in another tab is not for the drawer behind it.
    await screen.getByRole("tab", { name: "Documentation" }).click();
    await screen.getByRole("textbox", { name: "Source" }).click();
    await userEvent.keyboard("{Escape}");
    await screen.getByRole("tab", { name: "Étapes" }).click();
    await expect.element(drawer).toBeVisible();
  });

  it("says why a field of a step's drawer left for another tab was refused, back on its steps", async () => {
    served.shipOrder = asCode(TEXT);
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });
    const attempts = drawer.getByRole("textbox", { name: "Essais" });
    await attempts.fill("0");
    // Left for another tab: the field writes what is typed in it, which the writer refuses.
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await screen.getByRole("tab", { name: "Étapes" }).click();
    await expect
      .poll(() => drawer.getByRole("alert").query()?.textContent, SOON)
      .toContain("Le nombre d'essais est un entier, au moins 1.");
    await expect.element(attempts).toHaveValue("0");
    expect(code()).toContain("@Step({ attempts: 3 })");
    expect(served.formatRequests).toBe(0);
  });

  it("says why a name was refused when its tab is left and taken again, what is typed kept", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const name = screen.getByRole("textbox", { name: "Nom" });
    await name.fill("   ");
    await screen.getByRole("tab", { name: "Documentation" }).click();
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect
      .element(screen.getByText("Un workflow a un nom, sur une ligne."), SOON)
      .toBeVisible();
    await expect.element(name).toHaveValue("   ");
    expect(served.formatRequests).toBe(0);
  });

  it("keeps the name written when its tab is left and taken again while it is written", async () => {
    const release = holdFormat();
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const name = screen.getByRole("textbox", { name: "Nom" });
    await name.fill("Payer");
    await screen.getByRole("tab", { name: "Documentation" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect.element(name).toHaveValue("Payer");
    release();
    await expect.poll(code, SOON).toContain('name: "Payer",');
    await expect.element(name).toHaveValue("Payer");
  });

  it("shows read only a name the code gives as a whole, which no typed value replaces", async () => {
    for (const [settings, written] of [
      ["name,", "name"],
      ["...defaults,", "...defaults"],
    ] as const) {
      served.payOrder = PAY.replace(
        "type Input",
        'const name = "Payer";\nconst defaults = { name: "Payer" } as const;\n\ntype Input',
      ).replace('name: "Payer une commande",', settings);
      const screen = await open(PAY_ORDER);
      await screen.getByRole("tab", { name: "Réglages" }).click();
      const identity = screen.getByRole("region", { name: "Identité" });
      await expect
        .poll(() => identity.query()?.textContent, SOON)
        .toContain(`Écrit en code : ${written}. Modifiez-le dans la vue Code.`);
      expect(screen.getByRole("textbox", { name: "Nom" }).query(), written).toBeNull();
      await screen.unmount();
    }
    expect(served.formatRequests).toBe(0);
  });

  it("shows read only the event of a workflow whose input is not that event's schema", async () => {
    for (const [path, started, text] of [
      // An event named by a string, and no input.
      [WATCH_ORDER, "order.shipped", undefined],
      // A schema of its own.
      [LEGACY_SYNC, "legacy.sync_requested", undefined],
      // Its input the event's schema, but a spread after it may give another.
      [
        PAY_ORDER,
        "order.paid",
        PAY.replace("type Input", "const overrides = {};\n\ntype Input").replace(
          "input: orderPaidEvent.schema,",
          "input: orderPaidEvent.schema,\n  ...overrides,",
        ),
      ],
      // Its input the event's schema, but its run typed by hand: tsc would not tie them.
      [
        PAY_ORDER,
        "order.paid",
        PAY.replace(
          "type Input = z.output<typeof orderPaidEvent.schema>;",
          "interface Input {\n  order_id: string;\n  amount: number;\n}",
        ),
      ],
    ] as const) {
      if (text !== undefined) served.payOrder = text;
      const screen = await open(path);
      await screen.getByRole("tab", { name: "Réglages" }).click();
      const event = screen.getByRole("textbox", { name: "Événement" });
      await expect.element(event, SOON).toHaveValue(started);
      await expect.element(event).toHaveAttribute("readonly");
      // What holds in each case: not that its input is not the event's schema.
      await expect
        .element(event)
        .toHaveAccessibleDescription(
          /Cet événement se change dans la vue Code, avec l'entrée du workflow : l'outil ne la lit pas comme tirée de lui\./,
        );
      expect(screen.getByRole("combobox", { name: "Événement" }).query(), path).toBeNull();
      // Its input is not said to come from the event, nor to change in the event's file.
      const input = screen.getByRole("region", { name: "Entrée" });
      expect(input.element().textContent, path).not.toContain("L'entrée vient de l'événement");
      // A schema of its own shows its fields, which change in their table (G3); another input
      // changes in its code.
      if (path === LEGACY_SYNC) {
        expect(
          input.getByRole("table", { name: "Champs de l'entrée" }).query(),
          path,
        ).not.toBeNull();
        expect(
          input.getByRole("button", { name: "Ajouter un champ" }).query(),
          path,
        ).not.toBeNull();
      } else {
        expect(input.element().textContent, path).toContain(
          "Son entrée se modifie dans la vue Code",
        );
      }
      expect(screen.getByRole("button", { name: /^Modifier / }).query(), path).toBeNull();
      await screen.unmount();
    }
    expect(served.formatRequests).toBe(0);
  });

  it("merges a draft with the name its field writes on the way to « Fusionner »", async () => {
    const draft = staleDraft();
    // The write lands first, or after the merge would have: the merge waits for it either way.
    for (const held of [false, true]) {
      draft.stored = PAY;
      draft.stale = true;
      draft.merged.length = 0;
      const release = held ? holdFormat() : undefined;
      const screen = await open(PAY_ORDER);
      await screen.getByRole("tab", { name: "Réglages" }).click();
      await screen.getByRole("textbox", { name: "Nom" }).fill("Payer");
      await screen.getByRole("button", { name: "Fusionner" }).click();
      if (release) {
        await pause(400);
        release();
      }
      await expect.poll(code, SOON).toContain("version: 2");
      // No save of the text of before the merge comes after it.
      await pause(1500);
      expect(code(), `held: ${held}`).toContain("version: 2");
      expect(code(), `held: ${held}`).toContain('name: "Payer",');
      expect(draft.stored, `held: ${held}`).toContain("version: 2");
      expect(draft.stored, `held: ${held}`).toContain('name: "Payer",');
      // The draft the server merged held the name.
      expect(draft.merged, `held: ${held}`).toHaveLength(1);
      expect(draft.merged[0], `held: ${held}`).toContain('name: "Payer",');
      expect(screen.getByText(/Le code a changé pendant la modification/).query()).toBeNull();
      await screen.unmount();
    }
  });

  it("takes no key in the code while « Fusionner » runs: the merge stays, on its own base", async () => {
    const draft = staleDraft(1500);
    const screen = await open(PAY_ORDER);
    await screen.getByRole("button", { name: "Code", exact: true }).click();
    // A save a test before left waiting may land here, on HEAD: only those from the click count.
    const before = draft.bases.length;
    await screen.getByRole("button", { name: "Fusionner" }).click();
    const content = () => document.querySelector(".cm-content")!;
    // Read only while the server merges, as a screen reader is told; the notice says why.
    await expect.poll(() => content().getAttribute("aria-readonly")).toBe("true");
    await expect.element(screen.getByRole("button", { name: "Fusion…" })).toBeDisabled();
    await userEvent.click(content());
    await userEvent.keyboard("{Control>}{End}{/Control}// typed during the merge");
    // Past the pause before a save.
    await pause(800);
    await expect.poll(code, SOON).toContain("version: 2");
    await pause(1500);
    expect(code()).toContain("version: 2");
    expect(code()).not.toContain("typed during the merge");
    expect(draft.stored).toContain("version: 2");
    // No save of the text of before the merge, on the base of before it.
    expect(draft.bases.slice(before)).not.toContain(HEAD);
    // Merged, the code takes keys again.
    expect(content().getAttribute("aria-readonly")).toBeNull();
    await userEvent.click(content());
    await userEvent.keyboard("{Control>}{End}{/Control}// after");
    await expect.poll(code, SOON).toContain("// after");
    // Its save landed: left waiting, the pane gone would send it in the test after.
    await expect.poll(() => draft.stored, SOON).toContain("// after");
  });

  it("takes no key in the file opened again while « Fusionner » runs: the merge stays, on its own base", async () => {
    const draft = staleDraft(2500);
    const screen = await open(PAY_ORDER);
    await screen.getByRole("button", { name: "Code", exact: true }).click();
    const before = draft.bases.length;
    await screen.getByRole("button", { name: "Fusionner" }).click();
    // Another file, then this one again, before the server answers: a pane of its own.
    for (const path of [REFUND_ORDER, PAY_ORDER]) {
      await screen.router.navigate({
        to: "/projects/$project/editor",
        params: { project: "boutique" },
        search: { path },
      });
    }
    const content = () => document.querySelector(".cm-content")!;
    await expect.poll(code, SOON).toContain('slug: "pay-order"');
    // Read only there too, and the notice says why: no second merge is offered.
    await expect.poll(() => content().getAttribute("aria-readonly")).toBe("true");
    await expect.element(screen.getByRole("button", { name: "Fusion…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Fusionner" }).query()).toBeNull();
    await userEvent.click(content());
    await userEvent.keyboard("{Control>}{End}{/Control}// typed in the pane opened again");
    await expect.poll(() => draft.merged.length, { timeout: 8000 }).toBe(1);
    await expect.poll(code, SOON).toContain("version: 2");
    await pause(1500);
    expect(code()).not.toContain("typed in the pane opened again");
    expect(draft.stored).toContain("version: 2");
    expect(draft.stored).not.toContain("typed in the pane opened again");
    expect(draft.bases.slice(before)).not.toContain(HEAD);
    // Merged, it takes keys again, written in the merged code and saved on its base.
    expect(content().getAttribute("aria-readonly")).toBeNull();
    await userEvent.click(content());
    await userEvent.keyboard("{Control>}{End}{/Control}// after");
    await expect.poll(() => draft.stored, SOON).toContain("// after");
    expect(draft.stored).toContain("version: 2");
    expect(draft.bases.at(-1)).toBe("b".repeat(40));
  });

  it("takes back with Ctrl Z what is typed after « Fusionner », never the merge", async () => {
    const draft = staleDraft();
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await screen.getByRole("textbox", { name: "Nom" }).fill("Payer");
    await screen.getByRole("button", { name: "Fusionner" }).click();
    await expect.poll(code, SOON).toContain("version: 2");
    expect(code()).toContain('name: "Payer",');
    await screen.getByRole("tab", { name: "Étapes" }).click();
    await screen.getByRole("button", { name: "Code", exact: true }).click();
    const content = document.querySelector<HTMLElement>(".cm-content")!;
    await userEvent.click(content);
    await userEvent.keyboard("{Control>}{End}{/Control}// after");
    await expect.poll(code, SOON).toContain("// after");
    // Once for what was typed, once more for nothing: the history starts at the merged text.
    await userEvent.keyboard("{Control>}z{/Control}");
    await expect.poll(code, SOON).not.toContain("// after");
    await userEvent.keyboard("{Control>}z{/Control}");
    // Past the pause before a save.
    await pause(1500);
    expect(code()).toContain("version: 2");
    expect(code()).toContain('name: "Payer",');
    expect(draft.stored).toContain("version: 2");
    expect(draft.stored).toContain('name: "Payer",');
    expect(draft.stored).not.toContain("// after");
  });

  it("takes no setting nor documentation while « Fusionner » runs, then takes them again", async () => {
    staleDraft(1500);
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await screen.getByRole("button", { name: "Fusionner" }).click();
    const name = screen.getByRole("textbox", { name: "Nom" });
    const undoes = screen.getByRole("switch", { name: /Défaire ce qui a été fait/ });
    await expect.element(name).toBeDisabled();
    await expect.element(undoes).toBeDisabled();
    await expect.element(screen.getByRole("button", { name: "Fusion…" })).toBeDisabled();
    await screen.getByRole("tab", { name: "Documentation" }).click();
    const source = screen.getByRole("textbox", { name: "Source" });
    await expect.element(source).toHaveAttribute("readonly");
    await expect.poll(code, SOON).toContain("version: 2");
    await expect.element(source).not.toHaveAttribute("readonly");
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect.element(name).toBeEnabled();
    await expect.element(name).toHaveValue("Payer une commande");
    await expect.element(undoes).toBeEnabled();
    expect(served.formatRequests).toBe(0);
  });

  it("keeps « Fusion… » in sight while it merges a name written on the way to it", async () => {
    const draft = staleDraft(1500);
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const name = screen.getByRole("textbox", { name: "Nom" });
    await name.fill("Payer");
    await screen.getByRole("button", { name: "Fusionner" }).click();
    // The name lands before the server merges: the notice stays, and says why nothing is written.
    await expect.poll(code, SOON).toContain('name: "Payer",');
    expect(code()).not.toContain("version: 2");
    await expect.element(screen.getByRole("button", { name: "Fusion…" })).toBeDisabled();
    await expect.element(name).toBeDisabled();
    await expect.poll(code, SOON).toContain("version: 2");
    expect(draft.merged[0]).toContain('name: "Payer",');
  });

  it("offers « Fusionner » again when the merge fails once what was typed is saved", async () => {
    const draft = staleDraft(300);
    worker.use(
      http.post(
        "*/projects/:projectId/repository/drafts/merge",
        () =>
          HttpResponse.json(
            { statusCode: 503, problem: "executor_unavailable", message: "Down" },
            { status: 503 },
          ),
        { once: true },
      ),
    );
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await screen.getByRole("textbox", { name: "Nom" }).fill("Payer");
    const regions = new Set(document.querySelectorAll('[role="status"]'));
    await screen.getByRole("button", { name: "Fusionner" }).click();
    // The name is in the draft: the merge failed, not the save, and it is offered again.
    await expect.poll(() => draft.stored, SOON).toContain('name: "Payer",');
    const failed = screen.getByText(
      "Fusion impossible : Le serveur d'exécution ne répond pas : réessayez dans un instant.",
    );
    await expect.element(failed).toBeVisible();
    // Said as it comes: in a live region that was there before it.
    expect(regions.has(failed.element().closest('[role="status"]')!)).toBe(true);
    expect(screen.getByText(/Brouillon non enregistré/).query()).toBeNull();
    const again = screen.getByRole("button", { name: "Fusionner" });
    await expect.element(again).toBeEnabled();
    await again.click();
    await expect.poll(code, SOON).toContain("version: 2");
    expect(code()).toContain('name: "Payer",');
    expect(draft.merged).toHaveLength(1);
    expect(draft.merged[0]).toContain('name: "Payer",');
    expect(screen.getByText(/Fusion impossible/).query()).toBeNull();
  });

  it("offers no « Fusionner » when what was typed could not be saved: a merge would drop it", async () => {
    const draft = staleDraft(300);
    worker.use(
      http.put(
        "*/projects/:projectId/repository/drafts",
        () =>
          HttpResponse.json(
            { statusCode: 503, problem: "executor_unavailable", message: "Down" },
            { status: 503 },
          ),
        { once: true },
      ),
    );
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await screen.getByRole("textbox", { name: "Nom" }).fill("Payer");
    await screen.getByRole("button", { name: "Fusionner" }).click();
    await expect
      .element(
        screen.getByText(
          "Brouillon non enregistré : Le serveur d'exécution ne répond pas : réessayez dans un instant.",
        ),
      )
      .toBeVisible();
    // The code still holds the name, which no merge took: none is offered to drop it.
    expect(code()).toContain('name: "Payer",');
    expect(draft.merged).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Fusionner" }).query()).toBeNull();
  });

  it("says how « Fusionner » went, and leaves the focus in the pane once its notice goes", async () => {
    staleDraft();
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const regions = new Set(document.querySelectorAll('[role="status"]'));
    const merge = screen.getByRole("button", { name: "Fusionner" });
    await merge.click();
    const said = screen.getByText("Fusionné sans conflit avec le code de la branche.");
    await expect.element(said, SOON).toBeVisible();
    expect(regions.has(said.element().closest('[role="status"]')!)).toBe(true);
    // The notice of the stale draft goes, its button with the focus: the tab in sight takes it,
    // not the page.
    await expect.element(screen.getByRole("button", { name: /^Fusion/ })).not.toBeInTheDocument();
    await expect.poll(() => document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Réglages" }).element());
  });

  it("keeps « Fusionner » offered once what is typed in a stale draft is saved, and merges it", async () => {
    const draft = staleDraft();
    // A name written in Réglages, or a key in the code: saved, the draft still behind the branch.
    for (const way of ["name", "code"]) {
      draft.stored = PAY;
      draft.stale = true;
      draft.merged.length = 0;
      const screen = await open(PAY_ORDER);
      const typed = way === "name" ? 'name: "Payer",' : "// typed";
      if (way === "name") {
        await screen.getByRole("tab", { name: "Réglages" }).click();
        await screen.getByRole("textbox", { name: "Nom" }).fill("Payer");
        await userEvent.keyboard("{Enter}");
      } else {
        await screen.getByRole("button", { name: "Code", exact: true }).click();
        await userEvent.click(document.querySelector(".cm-content")!);
        await userEvent.keyboard(`{Control>}{End}{/Control}${typed}`);
      }
      await expect.poll(() => draft.stored, SOON).toContain(typed);
      const merge = screen.getByRole("button", { name: "Fusionner" });
      await expect.element(merge, SOON).toBeEnabled();
      await merge.click();
      await expect.poll(code, SOON).toContain("version: 2");
      expect(code(), way).toContain(typed);
      expect(draft.merged, way).toHaveLength(1);
      expect(draft.merged[0], way).toContain(typed);
      await screen.unmount();
    }
  });

  it("merges nothing after a save on its way as « Fusionner » is clicked fails: the merge would drop it", async () => {
    const draft = staleDraft(300);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    onTestFinished(() => release());
    let sent = false;
    worker.use(
      http.put(
        "*/projects/:projectId/repository/drafts",
        async () => {
          sent = true;
          await held;
          return HttpResponse.json(
            { statusCode: 503, problem: "executor_unavailable", message: "Down" },
            { status: 503 },
          );
        },
        { once: true },
      ),
    );
    const screen = await open(PAY_ORDER);
    await screen.getByRole("button", { name: "Code", exact: true }).click();
    await userEvent.click(document.querySelector(".cm-content")!);
    await userEvent.keyboard("{Control>}{End}{/Control}// typed");
    // Its save is on its way, nothing more waits: « Fusionner » is offered, and waits for it.
    await expect.poll(() => sent, SOON).toBe(true);
    await screen.getByRole("button", { name: "Fusionner" }).click();
    release();
    await expect
      .element(
        screen.getByText(
          "Brouillon non enregistré : Le serveur d'exécution ne répond pas : réessayez dans un instant.",
        ),
      )
      .toBeVisible();
    await pause(600);
    expect(draft.merged).toHaveLength(0);
    expect(code()).toContain("// typed");
    expect(screen.getByRole("button", { name: "Fusionner" }).query()).toBeNull();
  });

  it("writes the documentation typed as « Fusionner » starts before the server merges: nothing waits under the lock, the file left meanwhile", async () => {
    const draft = staleDraft(2500);
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Documentation" }).click();
    const source = screen.getByRole("textbox", { name: "Source" });
    await source.click();
    await userEvent.keyboard("a");
    // Leaving the source for the button writes « a », held: the merge waits for it.
    const release = holdFormat();
    await screen.getByRole("button", { name: "Fusionner" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    // A key typed meanwhile, the source still in focus as the lock comes: the lock leaves it, and
    // what it holds is written first.
    await source.click();
    await userEvent.keyboard("b");
    await pause(100);
    release();
    await expect.element(source).toHaveAttribute("readonly");
    expect(code()).toContain('description: "ab",');
    // Another file, while the server merges: nothing of this one waits to be written, and no loss
    // is said, not even for the moment a notice shows.
    let lossSaid = false;
    const watch = new MutationObserver(() => {
      if (document.body.textContent?.includes("La documentation tapée pendant la fusion")) {
        lossSaid = true;
      }
    });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    onTestFinished(() => watch.disconnect());
    await screen.router.navigate({
      to: "/projects/$project/editor",
      params: { project: "boutique" },
      search: { path: REFUND_ORDER },
    });
    await expect.poll(() => draft.merged.length, { timeout: 8000 }).toBe(1);
    expect(draft.merged[0]).toContain('description: "ab",');
    await expect.poll(() => draft.stored, SOON).toContain("version: 2");
    expect(draft.stored).toContain('description: "ab",');
    expect(lossSaid).toBe(false);
  });

  it("says the documentation that waits under the lock lost when the file is left during the merge", async () => {
    const draft = staleDraft(2500);
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Documentation" }).click();
    const source = screen.getByRole("textbox", { name: "Source" });
    await source.click();
    await userEvent.keyboard("a");
    const release = holdFormat();
    await screen.getByRole("button", { name: "Fusionner" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    // Typed, then the menu « Lien » opened as the lock comes: what waits is written with the link,
    // or once the menu closes; the lock holds it.
    await source.click();
    await userEvent.keyboard("b");
    await screen.getByRole("button", { name: "Lien" }).click();
    await expect
      .element(screen.getByRole("searchbox", { name: "Chercher un élément du projet" }))
      .toHaveFocus();
    release();
    await expect.element(source).toHaveAttribute("readonly");
    await screen.router.navigate({
      to: "/projects/$project/editor",
      params: { project: "boutique" },
      search: { path: REFUND_ORDER },
    });
    await expect
      .element(
        screen.getByText(
          "La documentation tapée pendant la fusion de pay-order.workflow.ts n'a pas pu s'écrire : tapez-la de nouveau.",
        ),
      )
      .toBeInTheDocument();
    await expect.poll(() => draft.merged.length, { timeout: 8000 }).toBe(1);
    expect(draft.merged[0]).toContain('description: "a",');
  });

  it("writes the name typed as « Fusionner » starts before the server merges: the lock leaves its field", async () => {
    const draft = staleDraft(1500);
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Documentation" }).click();
    await screen.getByRole("textbox", { name: "Source" }).click();
    await userEvent.keyboard("a");
    const release = holdFormat();
    await screen.getByRole("button", { name: "Fusionner" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    // Typed in Nom while « a » is on its way, and not left: the lock would disable it.
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const name = screen.getByRole("textbox", { name: "Nom" });
    await name.fill("Payer vite");
    release();
    await expect.element(name).toBeDisabled();
    await expect.poll(() => draft.merged.length, SOON).toBe(1);
    expect(draft.merged[0]).toContain('name: "Payer vite",');
    expect(draft.merged[0]).toContain('description: "a",');
    await expect.poll(code, SOON).toContain("version: 2");
    expect(code()).toContain('name: "Payer vite",');
    await expect.element(name).toBeEnabled();
    await expect.element(name).toHaveValue("Payer vite");
  });

  it("writes a setting of a step typed as « Fusionner » starts before the server merges", async () => {
    const text = asCode(TEXT).replace('slug: "ship-order",', 'slug: "ship-order", version: 1,');
    const draft = staleDraft(1500, { path: SHIP_ORDER, text });
    served.shipOrder = text;
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });
    await drawer.getByRole("textbox", { name: "Essais" }).fill("5");
    // Leaving Essais for the button writes it, held: typed in the next field meanwhile.
    const release = holdFormat();
    await screen.getByRole("button", { name: "Fusionner" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    const backoff = drawer.getByRole("textbox", { name: "Délai entre les essais" });
    await backoff.fill("2s");
    release();
    await expect.element(backoff).toBeDisabled();
    await expect.poll(() => draft.merged.length, SOON).toBe(1);
    expect(draft.merged[0]).toContain('@Step({ attempts: 5, backoff: "2s" })');
    await expect.poll(code, SOON).toContain("version: 2");
    expect(code()).toContain('@Step({ attempts: 5, backoff: "2s" })');
  });

  it("keeps the drawer of a part as it is while « Fusionner » runs: disabled, what is typed in it kept", async () => {
    const text = TEXT.replace('slug: "ship-order",', 'slug: "ship-order", version: 1,');
    staleDraft(1500, { path: SHIP_ORDER, text });
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    // The form is shown first (#518): the code is one click away.
    await drawer.getByRole("button", { name: "En code" }).click();
    const condition = drawer.getByRole("group", { name: "Condition", exact: true });
    await condition.getByRole("button", { name: "Référence" }).click();
    const reference = condition.getByRole("combobox");
    await reference.fill("order.paid");
    await userEvent.keyboard("{Enter}");
    const refusal = drawer.getByText("La condition : order n'est pas un nom connu à cet endroit.");
    await expect.element(refusal, SOON).toBeVisible();
    await screen.getByRole("button", { name: "Fusionner" }).click();
    await expect.element(screen.getByRole("button", { name: "Fusion…" })).toBeDisabled();
    // While it merges, the drawer and the pile stay as they are, nothing in them written.
    await expect.element(reference).toHaveAttribute("readonly");
    await expect.element(condition.getByRole("button", { name: "Expression" })).toBeDisabled();
    await expect.element(drawer.getByRole("button", { name: "Supprimer" })).toBeDisabled();
    await expect.element(drawer.getByRole("button", { name: "Ajouter après" })).toBeDisabled();
    // In its place, as the drawer's: no dialog opens to refuse what it adds.
    const addAtEnd = screen.getByRole("button", {
      name: "Ajouter un bloc à la fin du workflow",
      includeHidden: true,
    });
    await expect.element(addAtEnd).toBeVisible();
    await expect.element(addAtEnd).toBeDisabled();
    await expect.poll(code, SOON).toContain("version: 2");
    // Merged, the condition holds what was typed in it, and why it was refused.
    await expect.element(reference).not.toHaveAttribute("readonly");
    await expect.element(reference).toHaveValue("order.paid");
    await expect.element(refusal).toBeVisible();
    await expect.element(drawer.getByRole("button", { name: "Supprimer" })).toBeEnabled();
    await expect.element(addAtEnd).toBeEnabled();
    expect(code()).toContain('if (input.order_id === "") {');
    expect(served.formatRequests).toBe(0);
  });

  it("keeps the tabs of a workflow in their place from one tab to the next", async () => {
    const screen = await open(PAY_ORDER);
    const tabs = screen.getByRole("tablist", { name: "Nœuds du workflow" });
    await expect.element(tabs).toBeVisible();
    // The steps in the pile, its choice of view in the row above the tabs.
    await expect.element(screen.getByRole("group", { name: "Vue du workflow" })).toBeVisible();
    const top = () => tabs.element().getBoundingClientRect().top;
    const first = top();
    for (const name of ["Réglages", "Étapes", "Documentation", "Étapes"]) {
      const tab = screen.getByRole("tab", { name });
      await tab.click();
      await expect.element(tab).toHaveAttribute("aria-selected", "true");
      expect(top(), name).toBe(first);
    }
    // Off the steps, the choice of their view is out of sight, and of the keyboard. It keeps the
    // row's height, not its width: the names beside it are not cut for it.
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect
      .element(screen.getByRole("group", { name: "Vue du workflow" }))
      .not.toBeInTheDocument();
    const choice = document.querySelector('[role="group"][aria-label="Vue du workflow"]')!;
    const { width, right } = choice.getBoundingClientRect();
    expect(width).toBeLessThanOrEqual(4);
    const names = screen
      .getByRole("heading", { name: "pay-order.workflow.ts" })
      .element().parentElement!;
    expect(right - names.getBoundingClientRect().right).toBeLessThanOrEqual(8);
    await screen.getByRole("tab", { name: "Étapes" }).click();
    await expect.element(screen.getByRole("group", { name: "Vue du workflow" })).toBeVisible();
  });

  it("keeps its file and the trigger of a workflow in sight at the narrowest editor, whole on hover", async () => {
    await browser.viewport(1024, 768);
    onTestFinished(() => browser.viewport(1280, 800));
    const { drafts } = keepDrafts();
    // Started by an event, then by a route.
    for (const [path, text, slug] of [
      [PAY_ORDER, PAY, "pay-order"],
      [CHARGE_ORDER, CHARGE, "charge-order"],
    ] as const) {
      // Without a draft, then with one, whose controls take room in the row.
      for (const drafted of [false, true]) {
        if (drafted) drafts.set(path, text);
        const screen = await open(path);
        await expect.element(screen.getByRole("group", { name: "Vue du workflow" })).toBeVisible();
        if (drafted) {
          await expect
            .element(screen.getByRole("button", { name: "Abandonner le brouillon" }))
            .toBeVisible();
        }
        const heading = document.querySelector<HTMLElement>('[data-element="workflow"]')!;
        const row = heading.parentElement!;
        // What has no room is cut there, never drawn under « Vue du workflow » or « Brouillon ».
        expect(getComputedStyle(row).overflowX).toBe("hidden");
        /** How wide `element` is in sight, through every box that clips it in the row. */
        const seen = (element: Element) => {
          let { left, right, top, bottom } = element.getBoundingClientRect();
          for (let box = element.parentElement; box && box !== row.parentElement;) {
            const style = getComputedStyle(box);
            if (style.overflowX !== "visible") {
              const clip = box.getBoundingClientRect();
              left = Math.max(left, clip.left + parseFloat(style.borderLeftWidth));
              right = Math.min(right, clip.right - parseFloat(style.borderRightWidth));
              top = Math.max(top, clip.top + parseFloat(style.borderTopWidth));
              bottom = Math.min(bottom, clip.bottom - parseFloat(style.borderBottomWidth));
            }
            box = box.parentElement;
          }
          return bottom > top ? Math.max(0, right - left) : 0;
        };
        // In the pile, then in the code, whose « Chercher » takes room in the row.
        for (const view of ["pile", "code"]) {
          if (view === "code") {
            await screen.getByRole("button", { name: "Code", exact: true }).click();
            await expect
              .element(screen.getByRole("button", { name: "Chercher dans le fichier" }))
              .toBeVisible();
          }
          // The narrowest editor, then a little wider: the room the row leaves the chip grows.
          for (let width = 1024; width <= 1120; width += 8) {
            await browser.viewport(width, 768);
            const at = `${slug}, ${drafted ? "draft" : "no draft"}, ${view}, ${width} px`;
            // Cut, but drawn: a hover gives the rest. The folder gives way first.
            expect(seen(row.firstElementChild!), `${at}: the file`).toBeGreaterThanOrEqual(32);
            // The chip is whole, or out of sight: never a sliver of it. Its event keeps three
            // letters at least, or goes, its icon left; its route is never under three letters.
            const chip = heading.querySelector<HTMLElement>('[title^="Lancé par"]')!;
            const { width: whole } = chip.getBoundingClientRect();
            const shown = seen(chip);
            expect(shown < 0.5 || shown > whole - 0.5, `${at}: ${shown} of the chip`).toBe(true);
            if (shown > 0.5) {
              // Its icon, its padding and its border.
              const icon = chip.querySelector("svg");
              if (icon) {
                expect(whole, `${at}: the chip`).toBeGreaterThanOrEqual(
                  icon.getBoundingClientRect().width + 14 - 0.5,
                );
              }
              const words = seen(chip.lastElementChild!);
              if (!icon || words > 0) {
                expect(words, `${at}: ${chip.textContent}`).toBeGreaterThanOrEqual(16);
              }
            }
            // Without a draft, at the narrowest editor, all of it has room.
            if (!drafted && width === 1024) {
              for (const child of heading.children) {
                expect(seen(child), `${at}: ${child.textContent}`).toBeGreaterThanOrEqual(
                  child.getBoundingClientRect().width - 0.5,
                );
              }
            }
          }
          await browser.viewport(1024, 768);
        }
        await screen.unmount();
      }
    }
  });

  it("cuts the folder of a workflow's file before its names, all of them whole while it can", async () => {
    onTestFinished(() => browser.viewport(1280, 800));
    const screen = await open(PAY_ORDER);
    await expect.element(screen.getByRole("group", { name: "Vue du workflow" })).toBeVisible();
    const heading = document.querySelector<HTMLElement>('[data-element="workflow"]')!;
    const file = screen.getByRole("heading", { level: 1, name: "pay-order.workflow.ts" }).element();
    // The folder, in a box of one line that hides what goes to a second.
    const box = file.nextElementSibling!;
    const folder = box.lastElementChild!;
    expect(box.textContent).toBe("apps/api/src/orders/workflows");
    // Its whole path on hover, the folder gone or not.
    expect(file.getAttribute("title")).toBe(PAY_ORDER);
    const letters = (3 * folder.scrollWidth) / folder.textContent!.length;
    const event = heading.querySelector('[title^="Lancé par"] > .truncate')!;
    const names = [file, event];
    const { top } = file.getBoundingClientRect();
    const states = new Set<string>();
    // From a row with no room for it to one with all it needs.
    for (let width = 1024; width <= 1260; width += 4) {
      await browser.viewport(width, 800);
      const at = `${width} px`;
      // The names keep their line, the folder there or not.
      expect(file.getBoundingClientRect().top, at).toBe(top);
      const shown = folder.getBoundingClientRect();
      if (shown.width < 0.5 || shown.top >= box.getBoundingClientRect().bottom - 0.5) {
        states.add("gone");
        continue;
      }
      // In sight, three letters at least: never one alone, which would read as a word.
      expect(shown.width, at).toBeGreaterThanOrEqual(letters - 0.5);
      states.add(folder.scrollWidth > folder.clientWidth ? "cut" : "whole");
      // The folder gives way first: the name of the file and its event are whole while it is
      // there.
      for (const whole of names) {
        expect(whole.scrollWidth, `${at}: ${whole.textContent}`).toBeLessThanOrEqual(
          whole.clientWidth,
        );
      }
    }
    // With only its trigger beside it, the folder keeps room even at the narrowest editor.
    expect([...states]).toEqual(["cut", "whole"]);
  });

  it("writes its name, and says nothing when a run that fails undoes, the default", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const slug = screen.getByRole("textbox", { name: "Slug" });
    await expect.element(slug).toHaveAttribute("readonly");
    await expect.element(slug).toHaveAccessibleDescription(/^Lecture seule/);
    const name = screen.getByRole("textbox", { name: "Nom" });
    await name.fill("Payer");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain('name: "Payer",');

    const undoes = screen.getByRole("switch", { name: /Défaire ce qui a été fait/ });
    await expect.element(undoes).toBeChecked();
    await undoes.click();
    await expect.poll(() => formats.at(-1), SOON).toContain("rollbackOnFailure: false");
    await expect.element(undoes).not.toBeChecked();
  });

  it("shows the route that calls it read only: the controller of its module serves it, both change in code", async () => {
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    // Read, not a field: its method as a pill, its path as code (lot 8 of the big test).
    const route = screen.getByRole("group", { name: "Route", exact: true });
    await expect.element(route.getByText("POST", { exact: true })).toBeVisible();
    await expect.element(route.getByText("/charge", { exact: true })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Route" }).query()).toBeNull();
    // Changed on one side only, the route the console names would answer 404: both are named.
    await expect
      .element(route)
      .toHaveAccessibleDescription(
        /se change dans la vue Code, dans ce workflow et dans le contrôleur de son module, qui la sert : changée d'un seul côté, celle que dit la console répondrait 404\./,
      );
    expect(screen.getByRole("combobox", { name: "Méthode" }).query()).toBeNull();
    expect(screen.getByRole("textbox", { name: "Chemin" }).query()).toBeNull();
  });

  it("says a route it does not read in full, and how another start is written", async () => {
    served.chargeOrder = CHARGE.replace('path: "/charge"', "path: PATH");
    let screen = await open(CHARGE_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const route = screen.getByRole("group", { name: "Route", exact: true });
    await expect.element(route.getByText("POST", { exact: true })).toBeVisible();
    expect(route.element().querySelector("code")).toBeNull();
    await expect.element(route).toHaveAccessibleDescription(/pas lue en entier/);
    await screen.unmount();

    // A schedule written in code leaves its fields out.
    served.shipOrder = TEXT.replace('trigger: { type: "manual" }', 'trigger: { type: "cron" }');
    screen = await open();
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const trigger = screen.getByRole("region", { name: "Déclencheur" });
    await expect
      .poll(() => trigger.query()?.textContent)
      .toContain("Son horaire est écrit en code");
    await screen.unmount();

    // A trigger written in code is no kind the reader reads: the same words say it may be code.
    served.shipOrder = TEXT.replace(
      '@Workflow({ slug: "ship-order", trigger: { type: "manual" } })',
      'const TRIGGER = { type: "manual" } as const;\n\n@Workflow({ slug: "ship-order", trigger: TRIGGER })',
    );
    screen = await open();
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect
      .poll(() => screen.getByRole("region", { name: "Déclencheur" }).query()?.textContent)
      .toContain("ou écrit en code : il se lit dans la vue Code");
  });

  it("leaves a setting written in code to the Code view", async () => {
    served.payOrder = PAY.replace('slug: "pay-order",', "slug: SLUG,").replace(
      'name: "Payer une commande",',
      "name: NAME,\n  rollbackOnFailure: ROLLBACK,",
    );
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect.element(screen.getByText(/^Écrit en code : ROLLBACK\./)).toBeVisible();
    expect(screen.getByRole("switch").query()).toBeNull();
    const name = screen.getByRole("textbox", { name: "Nom" });
    await expect.element(name).toHaveAccessibleDescription(/Écrit en code : NAME/);
    // A slug written in code: no empty field for it.
    expect(screen.getByRole("textbox", { name: "Slug" }).query()).toBeNull();
    await expect
      .element(screen.getByText("Écrit en code : il se lit dans la vue Code."))
      .toBeVisible();
    expect(served.formatRequests).toBe(0);
    // A name written in code after its colon: its field is empty, and a value typed replaces it.
    await expect.element(name).toHaveValue("");
    await name.fill("Payer");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain('name: "Payer",');
    expect(formats.at(-1)).not.toContain("name: NAME");
  });

  it("leaves the documentation of a defineWorkflow, whose type takes none, to a class", async () => {
    const screen = await open(LEGACY_SYNC);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect
      .element(screen.getByText(/s'écrivent dans defineWorkflow\(…\), la forme que suit legacy/))
      .toBeVisible();
    await expect.element(screen.getByRole("textbox", { name: "Nom" })).toBeEnabled();
    await screen.getByRole("tab", { name: "Documentation" }).click();
    await expect
      .element(screen.getByText(/^Un workflow écrit avec defineWorkflow\(…\) ne prend pas/))
      .toBeVisible();
    expect(screen.getByRole("textbox", { name: "Source" }).query()).toBeNull();
    expect(screen.getByRole("toolbar", { name: "Mise en forme" }).query()).toBeNull();
  });

  it("is a stop of the keyboard when its documentation only says why it has no source", async () => {
    for (const path of [LEGACY_SYNC, SHIP_ORDER]) {
      // A defineWorkflow, and a documentation written in code.
      served.shipOrder = TEXT.replace(
        'trigger: { type: "manual" } })',
        `trigger: { type: "manual" }, description: \`Voir \${SLUG}\` })`,
      );
      const screen = await open(path);
      const tab = screen.getByRole("tab", { name: "Documentation" });
      await tab.click();
      (tab.element() as HTMLElement).focus();
      await userEvent.keyboard("{Tab}");
      await expect
        .poll(() => document.activeElement, { timeout: 1000 })
        .toBe(screen.getByRole("tabpanel", { name: "Documentation" }).element());
      await screen.unmount();
    }
  });

  it("keeps the organigramme where it was scrolled when its steps are shown again", async () => {
    // Wider than the pane: an if in each branch of an if, a step in each of theirs.
    const leaf = "await this.charge();";
    const branch = (test: string) =>
      `if (${test}) {\n        ${leaf}\n      } else {\n        ${leaf}\n      }`;
    served.payOrder = PAY.replace(
      `    ${leaf}\n`,
      `    if (input.amount > 10) {\n      ${branch("input.amount > 100")}\n    } else {\n      ${branch("input.amount > 1")}\n    }\n`,
    );
    setPreferences({ editorView: "organigram" });
    const screen = await renderApp(`/projects/boutique/editor?path=${PAY_ORDER}`, {
      keepPreferences: true,
    });
    const chart = screen.getByRole("group", { name: "Organigramme de pay-order" });
    await expect.element(chart, SOON).toBeVisible();
    const scroller = chart.element().parentElement!;
    await expect.poll(() => scroller.scrollWidth > scroller.clientWidth, SOON).toBe(true);
    // It opens on its middle, once.
    await expect.poll(() => scroller.scrollLeft).toBeGreaterThan(0);
    scroller.scrollLeft = 0;
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await screen.getByRole("tab", { name: "Étapes" }).click();
    await expect.element(chart).toBeVisible();
    await pause(200);
    expect(scroller.scrollLeft).toBe(0);
  });

  it("goes from tab to tab with the arrows of the keyboard", async () => {
    const screen = await open(PAY_ORDER);
    const steps = screen.getByRole("tab", { name: "Étapes" });
    await expect.element(steps).toBeVisible();
    (steps.element() as HTMLElement).focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect
      .poll(() => document.activeElement)
      .toBe(screen.getByRole("tab", { name: "Réglages" }).element());
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByRole("combobox", { name: "Événement" })).toBeVisible();
  });

  it("writes its documentation as it is typed, with a link to an element of the project", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Documentation" }).click();
    const source = screen.getByRole("textbox", { name: "Source" });
    await source.click();
    await userEvent.keyboard("# Payer{Enter}{Enter}Voir ");
    await screen.getByRole("button", { name: "Lien" }).click();
    await screen.getByRole("menuitem", { name: /order\.shipped/ }).click();
    // The source keeps the focus, its caret after the link: what is typed next follows it.
    await expect.poll(() => document.activeElement).toBe(source.element());
    await userEvent.keyboard(" ensuite.");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("description: `# Payer\n\nVoir [order.shipped](event:order.shipped) ensuite.`,");
    // The preview draws the element, not an address; its headings come under « Aperçu ».
    await expect
      .element(screen.getByText("Événement order.shipped", { exact: true }))
      .toBeVisible();
    await expect.element(screen.getByRole("heading", { name: "Payer", level: 3 })).toBeVisible();
    // A route of the branch is offered too.
    await screen.getByRole("button", { name: "Lien" }).click();
    await expect.element(screen.getByRole("menuitem", { name: /POST \/charge/ })).toBeVisible();
    await userEvent.keyboard("{Escape}");
  });

  it("keeps what is typed while what was typed before is written", async () => {
    const release = holdFormat();
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Documentation" }).click();
    const source = screen.getByRole("textbox", { name: "Source" });
    await source.click();
    await userEvent.keyboard("Un");
    // The first write waits for the formatter while more is typed.
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    await userEvent.keyboard(" deux");
    release();
    await expect.poll(() => formats.at(-1), SOON).toContain('description: "Un deux",');
    await expect.element(source).toHaveValue("Un deux");
  });

  it("is read only on a protected branch", async () => {
    worker.use(
      getListProjectsMockHandler({
        projects: [
          {
            ...project,
            environments: project.environments.map((environment) =>
              environment.name === "Production"
                ? { ...environment, branch: "main", protected: true }
                : environment,
            ),
          },
        ],
      }),
    );
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect.element(screen.getByRole("textbox", { name: "Nom" })).toBeDisabled();
    await expect.element(screen.getByRole("combobox", { name: "Événement" })).toBeDisabled();
    await expect
      .element(screen.getByRole("switch", { name: /Défaire ce qui a été fait/ }))
      .toHaveAttribute("aria-disabled", "true");
    // Said once, above the tabs: not again in the panel.
    expect(screen.getByText("Lecture seule : branche protégée.").elements()).toHaveLength(1);
    await screen.getByRole("tab", { name: "Documentation" }).click();
    await expect
      .element(screen.getByRole("textbox", { name: "Source" }))
      .toHaveAttribute("readonly");
    await expect.element(screen.getByRole("button", { name: "Gras" })).toBeDisabled();
    await expect.element(screen.getByRole("button", { name: "Lien" })).toBeDisabled();
    expect(served.formatRequests).toBe(0);
  });

  it("keeps its code editor when the code stops being read as a workflow: Ctrl Z takes it back", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("button", { name: "Code", exact: true }).click();
    const editor = document.querySelector(".cm-editor");
    await userEvent.click(document.querySelector(".cm-content")!);
    await userEvent.keyboard("{Control>}a{/Control}{Backspace}");
    await expect.element(screen.getByRole("tab", { name: "Étapes" })).not.toBeInTheDocument();
    expect(code()).toBe("");

    await userEvent.keyboard("{Control>}z{/Control}");
    await expect.poll(code, SOON).toContain('slug: "pay-order"');
    await expect.element(screen.getByRole("tab", { name: "Étapes" })).toBeVisible();
    expect(document.querySelector(".cm-editor")).toBe(editor);
    expect(editor?.contains(document.activeElement)).toBe(true);
  });

  it("shows where the focus is, on its panels and in its source", async () => {
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => document.activeElement?.getAttribute("role")).toBe("tabpanel");
    expect(getComputedStyle(document.activeElement!).boxShadow).not.toBe("none");

    await screen.getByRole("tab", { name: "Documentation" }).click();
    const source = screen.getByRole("textbox", { name: "Source" });
    await source.click();
    expect(getComputedStyle(source.element().parentElement!).boxShadow).not.toBe("none");
  });

  it("lets the keyboard into the preview of a long documentation, which scrolls", async () => {
    const long = Array.from({ length: 70 }, (_, at) => `Paragraphe ${at + 1}.`).join("\n\n");
    served.payOrder = PAY.replace(
      'name: "Payer une commande",',
      `name: "Payer une commande",\n  description: \`${long}\`,`,
    );
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Documentation" }).click();
    const preview = screen.getByRole("region", { name: "Aperçu" });
    await expect.element(preview.getByText("Paragraphe 70.")).toBeInTheDocument();
    const column = preview.element() as HTMLElement;
    expect(column.scrollHeight).toBeGreaterThan(column.clientHeight);
    await screen.getByRole("textbox", { name: "Source" }).click();
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => document.activeElement).toBe(column);
    expect(getComputedStyle(column).boxShadow).not.toBe("none");
  });
});
