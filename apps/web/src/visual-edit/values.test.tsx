// The drawer writes the values of a part (V3-valeur).
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { getPreferences } from "#src/lib/preferences";
import { pressToDrag } from "#src/lib/ui/press-to-drag";
import { optionsOf, pick } from "#src/testing";
import {
  AT,
  CHARGE,
  CHARGE_ORDER,
  HEAD,
  INDEXED,
  REFUND_ORDER,
  SOON,
  TEXT,
  WATCH,
  WATCH_ORDER,
  code,
  formats,
  holdFormat,
  indexOf,
  open,
  saves,
  served,
  worker,
} from "#src/visual-edit/fixtures";

// The writer as it is, each of its functions a spy: a test makes it throw once.
vi.mock("@repo/element-index", { spy: true });

describe("the drawer writes the values of a part (V3-valeur)", () => {
  /**
   * The emission of SHIP_ORDER, its drawer open: its field order_id is input.order_id. In the page
   * a test has `opened`, if any: a second one beside it would have the same buttons.
   */
  const emission = async (opened?: Awaited<ReturnType<typeof open>>) => {
    const screen = opened ?? (await open());
    await screen.getByRole("button", { name: /^Émettre/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Émettre · Émettre" });
    const sent = drawer.getByRole("region", { name: "Données envoyées" });
    const orderId = sent.getByRole("group", { name: "order_id", exact: true });
    await expect.element(orderId.getByRole("combobox")).toHaveValue("input.order_id");
    return { screen, drawer, sent, orderId };
  };

  it("changes the event an emission sends, among those of its application (#525)", async () => {
    const { drawer } = await emission();
    const chosen = drawer.getByRole("combobox", { name: "Événement" });
    await expect.element(chosen).toHaveValue("shipping.failed");
    expect(await optionsOf(chosen)).toEqual(
      expect.arrayContaining(["order.paid", "order.shipped"]),
    );
    await pick(chosen, "order.paid");
    // Written by its name, as the code wrote the old one; the data sent stay.
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("order.paid", { order_id: input.order_id });');
  });

  it("launches another workflow with the fields of its input, from a select of the workflows (ST-13)", async () => {
    served.watchOrder = WATCH.replace(
      'await emit("order.watched", { order_id: input.order_id });',
      'await launch("charge-order", { amount: input.order_id });',
    ).replace("import { emit, Step }", "import { launch, Step }");
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED.map((element) =>
            element.kind === "workflow" && element.slug === "charge-order"
              ? {
                  ...element,
                  input: {
                    fields: [
                      { name: "amount", type: "number", code: "z.number()", at: AT },
                      { name: "currency", type: "string", code: "z.string()", at: AT },
                    ],
                  },
                }
              : element,
          ),
          { ...INDEXED.find((element) => element.kind === "workflow"), slug: "refund-order" },
        ]),
      ),
    );
    const screen = await open(WATCH_ORDER);
    await screen.getByRole("button", { name: /Lancer un workflow/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Lancer un workflow$/ });
    const chosen = drawer.getByRole("combobox", { name: "Workflow" });
    await expect.element(chosen).toHaveValue("charge-order");
    // Its input as that workflow asks it, field by field, as a function's inputs are.
    const given = drawer.getByRole("region", { name: "Entrée donnée" });
    await expect.element(given.getByRole("group", { name: "amount", exact: true })).toBeVisible();
    expect(await optionsOf(chosen)).toContain("charge-order");
    // The field the call does not give yet is offered by name, as the workflow asks it.
    await given.getByRole("button", { name: "Ajouter un champ" }).click();
    await expect.element(screen.getByRole("option", { name: "currency" })).toBeVisible();
    await userEvent.keyboard("{Escape}");

    // Another workflow: its slug is written over the old one, the input stays as it was.
    await pick(chosen, "refund-order");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await launch("refund-order", { amount: input.order_id });');
  });

  it("writes the condition of an if, and refuses a name the code does not have there", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    // The form is shown first (#518): the code is one click away.
    await drawer.getByRole("button", { name: "En code" }).click();
    const condition = drawer.getByRole("group", { name: "Condition", exact: true });
    await expect
      .element(condition.getByRole("button", { name: "Expression" }))
      .toHaveAttribute("aria-pressed", "true");
    const field = condition.getByRole("textbox");
    await expect.element(field).toHaveValue('input.order_id === ""');

    await field.fill("input.order_id.length === 0");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain("if (input.order_id.length === 0) {");
    // Read again before the next edit (saved a moment after): the field shows what the code says.
    await expect.poll(() => saves.at(-1), SOON).toContain("if (input.order_id.length === 0) {");
    expect(formats).toHaveLength(1);

    await condition.getByRole("button", { name: "Référence" }).click();
    await condition.getByRole("combobox").fill("order.paid");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(drawer.getByText("La condition : order n'est pas un nom connu à cet endroit."), SOON)
      .toBeVisible();
    expect(formats).toHaveLength(1);
  });

  it("(#518) writes the condition of an if from a form of comparisons", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    await drawer.getByRole("button", { name: "Formulaire" }).click();
    // Each side is a value as the filter of a read gives one: a reference, a fixed value, an
    // expression.
    const left = drawer.getByRole("group", { name: "Gauche" });
    await expect
      .element(left.getByRole("button", { name: "Référence" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect.element(left.getByRole("combobox")).toHaveValue("input.order_id");
    const right = drawer.getByRole("group", { name: "Droite" });
    await expect
      .element(right.getByRole("button", { name: "Valeur fixe" }))
      .toHaveAttribute("aria-pressed", "true");
    await right.getByRole("textbox").fill("A-12");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain('if (input.order_id === "A-12") {');
    await expect.poll(() => saves.at(-1), SOON).toContain('if (input.order_id === "A-12") {');
    // A name the code does not have there is refused under its field, nothing written.
    const written = formats.length;
    await left.getByRole("combobox").fill("order.paid");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(left.getByText("Gauche : order n'est pas un nom connu à cet endroit."), SOON)
      .toBeVisible();
    expect(formats).toHaveLength(written);
    await userEvent.keyboard("{Escape}");

    await drawer.getByRole("combobox", { name: "Comparaison" }).selectOptions("!==");
    await expect.poll(() => formats.at(-1), SOON).toContain('if (input.order_id !== "A-12") {');

    // A second condition, joined by and, then by or.
    await drawer.getByRole("button", { name: "Ajouter une condition" }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('if (input.order_id !== "A-12" && input === null) {');
    await drawer.getByRole("combobox", { name: "Reliées par" }).selectOptions("or");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('if (input.order_id !== "A-12" || input === null) {');
    // Back to the code.
    await drawer.getByRole("button", { name: "En code" }).click();
    await expect
      .element(drawer.getByRole("group", { name: "Condition", exact: true }))
      .toBeVisible();
  });

  it("reaches the comparison of an if at the first click, the list of a side not covering it", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    const left = drawer.getByRole("group", { name: "Gauche" });
    await left.getByRole("combobox").click();
    // A click only puts the cursor in the field: the list opens as one types.
    expect(screen.getByRole("listbox").elements()).toHaveLength(0);
    const comparison = drawer.getByRole("combobox", { name: "Comparaison" });
    await userEvent.click(comparison);
    // The click reached the comparison: it is not read only, and its own list took the focus.
    expect(comparison.element().contains(document.activeElement)).toBe(true);
    await expect.element(comparison).toBeEnabled();
    await left.getByRole("combobox").fill("inp");
    await expect.element(screen.getByRole("listbox")).toBeVisible();
  });

  it("explains under the comparison that equal to nothing is « est vide », until the right side is given", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    const hint = "Égal à rien revient à « est vide » : le titre le dit.";
    // `=== ""` is a value given: no help. A condition added compares with nothing.
    expect(drawer.getByText(/revient à/).elements()).toHaveLength(0);
    await drawer.getByRole("button", { name: "Ajouter une condition" }).click();
    await expect.element(drawer.getByText(hint)).toBeVisible();
    // The comparison the help is under, found from its text: the first row is a value given.
    const added = drawer.getByText(hint).element().closest("div")?.querySelector("select");
    await userEvent.selectOptions(added!, "!==");
    await expect
      .element(
        drawer.getByText("Différent de rien revient à « n'est pas vide » : le titre le dit."),
      )
      .toBeVisible();
    // The right side given a value: no help.
    const right = () =>
      drawer.getByRole("group", { name: "Droite", exact: true }).elements().at(-1)!;
    await userEvent.selectOptions(right().querySelector("select")!, "Texte");
    await userEvent.fill(right().querySelector("input")!, "A-12");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain('!== "A-12"');
    await expect.poll(() => drawer.getByText(/revient à/).elements().length, SOON).toBe(0);
    // Only the two comparisons that read as « est vide » have the help.
    await userEvent.selectOptions(added!, ">");
    expect(drawer.getByText(/revient à/).elements()).toHaveLength(0);
  });

  it("(#518) shows the form first, says a name tested false, and leaves true once it is empty", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    await expect
      .element(drawer.getByRole("button", { name: "Formulaire" }))
      .toHaveAttribute("aria-pressed", "true");
    // The right side, a value as the left one, until the comparison tests one side only.
    const right = drawer.getByRole("group", { name: "Droite", exact: true });
    await expect.element(right).toBeVisible();
    await drawer.getByRole("combobox", { name: "Comparaison" }).selectOptions("falsy");
    await expect.poll(() => formats.at(-1), SOON).toContain("if (!input.order_id) {");
    await expect.poll(() => saves.at(-1), SOON).toContain("if (!input.order_id) {");
    // A test has no right side; the form still says it once the code is read again.
    await expect.element(right).not.toBeInTheDocument();
    await expect
      .element(drawer.getByRole("combobox", { name: "Comparaison" }))
      .toHaveValue("falsy");

    await drawer.getByRole("button", { name: "Retirer la condition" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("if (true) {");
    await expect
      .element(drawer.getByText("Toujours vrai : ajoutez une condition pour choisir la branche."))
      .toBeVisible();
    await drawer.getByRole("button", { name: "Ajouter une condition" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("if (input === null) {");
  });

  it("(#517) adds a group in the condition, joined the other way, its own switch and border", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    await drawer.getByRole("button", { name: "Formulaire" }).click();
    await drawer.getByRole("button", { name: "Ajouter un groupe" }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('if (input.order_id === "" && (input === null || input === null)) {');
    const group = drawer.getByRole("group", { name: "Groupe" });
    await expect.element(group).toBeVisible();
    expect(group.element().className).toContain("border-sky");
    // Its own switch, apart from the one of the whole condition.
    await group.getByRole("combobox", { name: "Reliées par" }).selectOptions("and");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('if (input.order_id === "" && (input === null && input === null)) {');
    await group.getByRole("button", { name: "Retirer le groupe" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain('if (input.order_id === "") {');
  });

  it("(#517) drags a condition by its grip only, so that grabbing a field never drags the panel", async () => {
    pressToDrag.delay = 0;
    onTestFinished(() => {
      pressToDrag.delay = 200;
    });
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    await drawer.getByRole("button", { name: "Formulaire" }).click();
    await drawer.getByRole("button", { name: "Ajouter une condition" }).click();
    await expect
      .poll(() => drawer.element().querySelectorAll("[data-condition-row]").length, SOON)
      .toBe(2);
    const rows = [...drawer.element().querySelectorAll<HTMLElement>("[data-condition-row]")];
    // Nothing but the grips is draggable: a field, or the row around it, is not.
    const draggable = [...drawer.element().querySelectorAll("[draggable=true]")];
    expect(draggable).toHaveLength(2);
    for (const row of rows) expect(row.getAttribute("draggable")).toBeNull();
    for (const grip of draggable) expect(rows.some((row) => row.contains(grip))).toBe(true);
    // The second dropped on the first goes before it: the two swap.
    const transfer = new DataTransfer();
    const fire = (element: Element, type: string) =>
      element.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }),
      );
    const before = formats.length;
    fire(draggable[1]!, "dragstart");
    await new Promise((resolve) => setTimeout(resolve, 50));
    fire(rows[0]!, "dragover");
    fire(rows[0]!, "drop");
    await expect.poll(() => formats.length, SOON).toBeGreaterThan(before);
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain(`if (input === null && input.order_id === "") {`);
  });

  it("opens the Code view at the condition from « Ouvrir dans le code », and at the value of a field", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    // The form is shown first (#518): the code is one click away.
    await drawer.getByRole("button", { name: "En code" }).click();
    await drawer
      .getByRole("group", { name: "Condition", exact: true })
      .getByRole("button", { name: "Ouvrir dans le code" })
      .click();
    await expect.element(drawer).not.toBeInTheDocument();
    // `if (input.order_id === "")`: the caret before `input`.
    await expect.element(screen.getByText("Ln 16, Col 9")).toBeVisible();
    expect(getPreferences().editorView).toBe("code");

    await screen.getByRole("button", { name: "Pile", exact: true }).click();
    const { orderId } = await emission(screen);
    await orderId.getByRole("button", { name: "Expression" }).click();
    await orderId.getByRole("button", { name: "Ouvrir dans le code" }).click();
    // `{ order_id: input.order_id }` of the emission: the caret before its value.
    await expect.element(screen.getByText("Ln 13, Col 51")).toBeVisible();
    expect(served.formatRequests).toBe(0);
  });

  it("puts a value back on the first Échap, and closes the drawer on the next", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    // The form is shown first (#518): the code is one click away.
    await drawer.getByRole("button", { name: "En code" }).click();
    const field = drawer
      .getByRole("group", { name: "Condition", exact: true })
      .getByRole("textbox");
    await field.fill("input.order_id.len");
    await userEvent.keyboard("{Escape}");
    await expect.element(field).toHaveValue('input.order_id === ""');
    await expect.element(drawer).toBeVisible();
    expect(document.activeElement).toBe(field.element());
    // Again, the value as the code says: as in a field of the settings, it closes the drawer.
    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
    expect(served.formatRequests).toBe(0);
  });

  it("puts back on Échap a kind chosen and not written, then closes the drawer", async () => {
    const { drawer, orderId } = await emission();
    await orderId.getByRole("button", { name: "Valeur fixe" }).click();
    await orderId.getByRole("textbox").click();
    await userEvent.keyboard("{Escape}");
    await expect
      .element(orderId.getByRole("button", { name: "Référence" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect.element(drawer).toBeVisible();
    orderId.getByRole("combobox").element().focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
    expect(served.formatRequests).toBe(0);
  });

  it("writes yes given back while no is written: the last one given", async () => {
    const { orderId } = await emission();
    await orderId.getByRole("button", { name: "Valeur fixe" }).click();
    await orderId.getByRole("combobox", { name: "order_id : son type" }).selectOptions("boolean");
    await expect.poll(() => saves.at(-1), SOON).toContain("{ order_id: true }");
    const release = holdFormat();
    await orderId.getByRole("button", { name: "Non", exact: true }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(2);
    await orderId.getByRole("button", { name: "Oui", exact: true }).click();
    release();

    await expect.poll(() => formats.length, SOON).toBe(3);
    expect(formats.map((text) => /failed", \{ order_id: (\w+) \}/.exec(text)?.[1])).toEqual([
      "true",
      "false",
      "true",
    ]);
    await expect.poll(() => saves.at(-1), SOON).toContain("{ order_id: true }");
    await expect
      .element(orderId.getByRole("button", { name: "Oui", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("writes null chosen again while yes or no is written", async () => {
    const { orderId } = await emission();
    await orderId.getByRole("button", { name: "Valeur fixe" }).click();
    const type = orderId.getByRole("combobox", { name: "order_id : son type" });
    await type.selectOptions("null");
    await expect.poll(() => saves.at(-1), SOON).toContain("{ order_id: null }");
    const release = holdFormat();
    await type.selectOptions("boolean");
    await expect.poll(() => served.formatRequests, SOON).toBe(2);
    await type.selectOptions("null");
    release();

    await expect.poll(() => formats.length, SOON).toBe(3);
    expect(formats.at(-1)).toContain("{ order_id: null }");
    await expect.poll(() => saves.at(-1), SOON).toContain("{ order_id: null }");
  });

  it("closes the list of names on Échap, then puts the reference back", async () => {
    const { screen, drawer, orderId } = await emission();
    const field = orderId.getByRole("combobox");
    await field.fill("in");
    await expect.element(screen.getByRole("option", { name: /^input/ }).first()).toBeVisible();
    await userEvent.keyboard("{Escape}");
    // The list only.
    expect(document.querySelector("[role=option]")).toBeNull();
    await expect.element(field).toHaveValue("in");
    await expect.element(drawer).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(field).toHaveValue("input.order_id");
    await expect.element(drawer).toBeVisible();
    // A name that is in no list: nothing is open, nothing hidden; Échap puts it back too.
    await field.fill("zzz");
    expect(document.querySelector("[role=listbox]")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect.element(field).toHaveValue("input.order_id");
    await expect.element(drawer).toBeVisible();
    // The reference as the code says it, the list closed: Échap closes the drawer.
    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
    expect(served.formatRequests).toBe(0);
  });

  it("writes only the name picked with the keyboard", async () => {
    const { orderId } = await emission();
    const field = orderId.getByRole("combobox");
    await field.fill("input");
    await expect.element(orderId.getByRole("combobox")).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("shipping.failed", { order_id: input });');
    // Saved a moment later: a second write would have come before.
    await expect.poll(() => saves.at(-1), SOON).toContain("{ order_id: input }");
    expect(formats).toHaveLength(1);
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it("writes nothing when « Valeur fixe » is chosen and its field left untouched", async () => {
    const { orderId } = await emission();
    await orderId.getByRole("button", { name: "Valeur fixe" }).click();
    await orderId.getByRole("textbox").click();
    await userEvent.keyboard("{Tab}");
    // An expression of the same code is not written either.
    await orderId.getByRole("button", { name: "Expression" }).click();
    await orderId.getByRole("textbox").click();
    await userEvent.keyboard("{Tab}");
    await orderId.getByRole("button", { name: "Valeur fixe" }).click();
    await orderId.getByRole("textbox").fill("x");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("shipping.failed", { order_id: "x" });');
    expect(formats).toHaveLength(1);
  });

  it("keeps the focus in a value the code reads back as another kind", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    // The form is shown first (#518): the code is one click away.
    await drawer.getByRole("button", { name: "En code" }).click();
    const condition = drawer.getByRole("group", { name: "Condition", exact: true });
    await condition.getByRole("textbox").fill("input.order_id");
    await userEvent.keyboard("{Enter}");
    // A name: read back as a reference.
    await expect
      .element(condition.getByRole("button", { name: "Référence" }), SOON)
      .toHaveAttribute("aria-pressed", "true");
    expect(document.activeElement).toBe(condition.getByRole("combobox").element());
    expect(formats).toHaveLength(1);
  });

  it("chooses the type of a fixed value with the keyboard, written when it is left, and yes or no", async () => {
    const { orderId } = await emission();
    await orderId.getByRole("button", { name: "Valeur fixe" }).click();
    const type = orderId.getByRole("combobox", { name: "order_id : son type" });
    await type.click();
    await userEvent.keyboard("{Escape}");
    // The arrows move the choice, at each key on Windows: nothing is written yet.
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    await expect.element(type).toHaveValue("null");
    expect(served.formatRequests).toBe(0);
    await userEvent.keyboard("{Tab}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("shipping.failed", { order_id: null });');
    expect(formats).toHaveLength(1);

    await type.selectOptions("boolean");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("shipping.failed", { order_id: true });');
    expect(formats).toHaveLength(2);
    await orderId.getByRole("button", { name: "Non", exact: true }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("shipping.failed", { order_id: false });');
    expect(formats).toHaveLength(3);
  });

  it("sets, adds and takes off the fields of what an emission sends, the focus kept", async () => {
    const { sent, orderId } = await emission();

    // A fixed value, written as a string.
    await orderId.getByRole("button", { name: "Valeur fixe" }).click();
    await orderId.getByRole("textbox").fill("x");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("shipping.failed", { order_id: "x" });');
    await expect.element(orderId.getByRole("textbox"), SOON).toHaveValue("x");
    expect(formats).toHaveLength(1);
    // The value runs the whole width, under the trash can of its row (feedback PDF p. 18, #521).
    const trash = sent.getByRole("button", { name: "Retirer le champ order_id" }).element();
    expect(
      orderId.getByRole("textbox").element().getBoundingClientRect().right,
    ).toBeGreaterThanOrEqual(trash.getBoundingClientRect().right - 1);

    // Added, then given up by its red trash can, with no « Cancel » (feedback PDF p. 18, #521):
    // the focus goes to the name, then back to the button.
    const add = sent.getByRole("button", { name: "Ajouter un champ" });
    await add.click();
    const name = sent.getByRole("textbox", { name: "Nom du champ" });
    expect(document.activeElement).toBe(name.element());
    expect(sent.getByRole("button", { name: "Annuler" }).query()).toBeNull();
    const giveUp = sent.getByRole("button", { name: "Ne pas ajouter ce champ" });
    expect(giveUp.element().querySelector("svg.lucide-trash-2.text-destructive")).not.toBeNull();
    await giveUp.click();
    expect(document.activeElement).toBe(add.element());

    // Leaving the name with Tab names the field as Entrée does, instead of dropping what was typed.
    await add.click();
    await name.fill("tmp");
    await userEvent.keyboard("{Tab}");
    const tmp = sent.getByRole("group", { name: "tmp", exact: true });
    await expect.element(tmp).toBeVisible();
    await tmp.getByRole("button", { name: "Ne pas ajouter ce champ" }).click();
    await expect.element(add).toHaveFocus();

    // A new field: named first, then given its value in a row of its own, the name field gone;
    // the event offers no name, so no list hides the rest of the drawer.
    await add.click();
    await name.fill("reason");
    await userEvent.keyboard("{Enter}");
    const reason = sent.getByRole("group", { name: "reason", exact: true });
    await expect.element(reason).toBeVisible();
    // The focus in its value, to give it at once.
    await expect.element(reason.getByRole("combobox")).toHaveFocus();
    expect(sent.getByRole("textbox", { name: "Nom du champ" }).query()).toBeNull();
    await expect
      .element(reason.getByRole("button", { name: "Ne pas ajouter ce champ" }))
      .toBeVisible();
    await reason.getByRole("button", { name: "Valeur fixe" }).click();
    await reason.getByRole("textbox").fill("late");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("shipping.failed", { order_id: "x", reason: "late" });');
    await expect
      .element(sent.getByRole("button", { name: "Retirer le champ reason" }), SOON)
      .toBeVisible();
    expect(sent.getByRole("textbox", { name: "Nom du champ" }).query()).toBeNull();
    expect(formats).toHaveLength(2);
    // (#521) What takes a field off is a red trash can.
    expect(
      sent
        .getByRole("button", { name: "Retirer le champ reason" })
        .element()
        .querySelector("svg.lucide-trash-2.text-destructive"),
    ).not.toBeNull();
    // In the field it now is.
    expect(document.activeElement).toBe(reason.getByRole("textbox").element());

    await sent.getByRole("button", { name: "Retirer le champ reason" }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("shipping.failed", { order_id: "x" });');
    await expect.element(reason, SOON).not.toBeInTheDocument();
    expect(formats).toHaveLength(3);
    // Its row gone, the focus goes to the field before it, none being after.
    expect(document.activeElement).toBe(
      sent.getByRole("button", { name: "Retirer le champ order_id" }).element(),
    );
  });

  it("gives a field of the event its own control as a fixed value: yes or no, a value of its list, a date (P15)", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          {
            kind: "event",
            path: "apps/api/src/orders/events/shipping-failed.event.ts",
            at: AT,
            declaredAs: "shippingFailedEvent",
            name: "shipping.failed",
            fields: ["order_id", "retry", "reason", "on"],
            schema: {
              fields: [
                { name: "order_id", type: "text", format: "uuid", code: "z.uuid()", at: AT },
                { name: "retry", type: "boolean", code: "z.boolean()", at: AT },
                {
                  name: "reason",
                  type: "enum",
                  values: ["carrier", "address"],
                  code: 'z.enum(["carrier", "address"])',
                  at: AT,
                },
                { name: "on", type: "text", format: "date", code: "z.iso.date()", at: AT },
              ],
            },
          },
        ]),
      ),
    );
    const { sent } = await emission();
    const add = sent.getByRole("button", { name: "Ajouter un champ" });
    // Named as the event names it: its control follows the name typed.
    const named = async (field: string) => {
      await add.click();
      await sent.getByRole("combobox", { name: "Nom du champ" }).fill(field);
      await userEvent.keyboard("{Enter}");
      return sent.getByRole("group", { name: field, exact: true });
    };

    // A yes or no opens as one, neither given: a click writes it.
    const retry = await named("retry");
    await expect
      .element(retry.getByRole("button", { name: "Valeur fixe" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(retry.getByRole("combobox", { name: "retry : son type" }))
      .toHaveValue("boolean");
    await expect
      .element(retry.getByRole("button", { name: "Oui" }))
      .toHaveAttribute("aria-pressed", "false");
    await expect
      .element(retry.getByRole("button", { name: "Non" }))
      .toHaveAttribute("aria-pressed", "false");
    expect(formats).toHaveLength(0);
    await retry.getByRole("button", { name: "Non" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("retry: false");
    expect(formats).toHaveLength(1);

    // A list of values: its values to pick, the first one picked written.
    const reason = await named("reason");
    await expect
      .element(reason.getByRole("combobox", { name: "reason : son type" }))
      .toHaveValue("enum");
    const choice = reason.getByRole("combobox", { name: "reason", exact: true });
    await expect
      .poll(() => [...choice.element().querySelectorAll("option")].map((option) => option.text))
      .toEqual(["Choisir une valeur", "carrier", "address"]);
    await choice.selectOptions("address");
    await expect.poll(() => formats.at(-1), SOON).toContain('reason: "address"');
    // Read back, it shows in its list.
    await expect
      .element(
        sent
          .getByRole("group", { name: "reason", exact: true })
          .getByRole("combobox", { name: "reason", exact: true }),
        SOON,
      )
      .toHaveValue("address");
    expect(formats).toHaveLength(2);

    // A text written as a day: a field of a date, written on Entrée.
    const on = await named("on");
    const day = on.getByLabelText("on", { exact: true });
    await expect.element(day).toHaveAttribute("type", "date");
    await day.fill("2026-12-08");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain('on: "2026-12-08"');
    expect(formats).toHaveLength(3);
  });

  // « Choose the field to add or to change » (feedback PDF p. 18, #521): one the object has is
  // changed where it is.
  it("goes to the value of a field the object already has, when it is chosen to add", async () => {
    const { sent, orderId } = await emission();
    await sent.getByRole("button", { name: "Ajouter un champ" }).click();
    await sent.getByRole("textbox", { name: "Nom du champ" }).fill("order_id");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(sent.getByRole("textbox", { name: "Nom du champ" }))
      .not.toBeInTheDocument();
    expect(sent.getByRole("group", { name: "order_id", exact: true }).elements()).toHaveLength(1);
    expect(orderId.element().contains(document.activeElement)).toBe(true);
    expect(served.formatRequests).toBe(0);
    expect(code()).toContain("{ order_id: input.order_id }");
  });

  it("offers the names the code has there, and writes the one picked", async () => {
    const { screen, orderId } = await emission();
    const field = orderId.getByRole("combobox");
    await field.fill("in");
    const option = screen.getByRole("option", { name: /^input/ });
    await expect.element(option).toBeVisible();
    // The group of the names, not the card of the settings kept behind their tab.
    await expect
      .element(screen.getByRole("listbox").getByText("Entrée", { exact: true }))
      .toBeVisible();
    await option.click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await emit("shipping.failed", { order_id: input });');
    expect(formats).toHaveLength(1);
  });

  // An event the file imports had no type beside its name (TB-10, #462).
  it("says what an event the file imports is, as it has no type written", async () => {
    served.shipOrder = TEXT.replace(
      'import { httpRequest } from "@repo/workflow/runtime";',
      'import { httpRequest } from "@repo/workflow/runtime";\nimport { orderShippedEvent } from "#src/orders/events/order-shipped.event";',
    );
    const { screen, orderId } = await emission();
    await orderId.getByRole("combobox").fill("orderS");
    const option = screen.getByRole("option", { name: /^orderShippedEvent/ });
    await expect.element(option).toHaveTextContent("orderShippedEventévénement");
  });

  it("offers the fields of the input when run takes it whole, not of a name taken out of it", async () => {
    const screen = await open(WATCH_ORDER);
    await screen.getByRole("button", { name: /Émettre/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Émettre$/ });
    const field = drawer
      .getByRole("group", { name: "order_id", exact: true })
      .getByRole("combobox");
    await field.fill("input.");
    await expect.element(screen.getByRole("option", { name: "input.order_id" })).toBeVisible();
    // A field is a sub-list of its name (#516): indented under it.
    expect(screen.getByRole("option", { name: "input.order_id" }).element().className).toContain(
      "ml-4",
    );
  });

  it("offers no field of a name taken out of the input", async () => {
    served.watchOrder = WATCH.replace(
      "run(input: { order_id: string })",
      "run({ order_id }: { order_id: string })",
    ).replace("{ order_id: input.order_id }", "{ order_id: order_id }");
    const screen = await open(WATCH_ORDER);
    await screen.getByRole("button", { name: /Émettre/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Émettre$/ });
    const field = drawer
      .getByRole("group", { name: "order_id", exact: true })
      .getByRole("combobox");
    await field.fill("order");
    await expect
      .element(screen.getByRole("option", { name: "order_id", exact: true }))
      .toBeVisible();
    expect(screen.getByRole("option", { name: "order_id.order_id" }).query()).toBeNull();
  });

  it("shows read only a condition that calls a step", async () => {
    const screen = await open(WATCH_ORDER);
    await screen.getByRole("button", { name: /Si/ }).first().click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    await expect.element(drawer.getByText("await this.paid()", { exact: true })).toBeVisible();
    expect(drawer.getByRole("group", { name: "Condition", exact: true }).query()).toBeNull();
  });

  it("shows read only a condition that calls a step with a key read as code", async () => {
    served.watchOrder = WATCH.replace(
      "if (await this.paid())",
      "if (await step(input.order_id, async () => true))",
    ).replace("import { emit, Step }", "import { emit, step, Step }");
    const screen = await open(WATCH_ORDER);
    await screen.getByRole("button", { name: /Si/ }).first().click();
    const drawer = screen.getByRole("complementary", { name: /· Si$/ });
    await expect
      .element(drawer.getByText("await step(input.order_id, async () => true)", { exact: true }))
      .toBeVisible();
    expect(drawer.getByRole("group", { name: "Condition", exact: true }).query()).toBeNull();
  });

  it("says a method and options written in code, and leaves them to the Code view", async () => {
    const screen = await open(WATCH_ORDER);
    await screen.getByRole("button", { name: /^post Appel HTTP/ }).click();
    const post = screen.getByRole("complementary", { name: "post · Appel HTTP" });
    await expect.element(post.getByText(/^Écrit en code : verb/)).toBeVisible();
    expect(post.getByRole("combobox", { name: "Méthode" }).query()).toBeNull();
    // The address is still written here.
    await expect
      .element(post.getByRole("group", { name: "Adresse", exact: true }).getByRole("textbox"))
      .toHaveValue("https://carrier.example/a");

    await screen.getByRole("button", { name: /^send Appel HTTP/ }).click();
    const send = screen.getByRole("complementary", { name: "send · Appel HTTP" });
    await expect
      .element(send.getByText(/^Ses options sont écrites en code : options/))
      .toBeVisible();
    expect(send.getByRole("group", { name: "Adresse", exact: true }).query()).toBeNull();
  });

  it("changes the event a wait waits for, among those of its application (R30)", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^shipped Attendre/ }).click();
    const drawer = screen.getByRole("complementary", { name: "shipped · Attendre" });
    const chosen = drawer.getByRole("combobox", { name: "Événement" });
    await expect.element(chosen).toHaveValue("order.shipped");
    expect(await optionsOf(chosen)).toEqual(
      expect.arrayContaining(["order.paid", "order.shipped"]),
    );
    await pick(chosen, "order.paid");
    // Written as the code wrote the old one, by its definition; its key and its delay stay.
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await waitFor(orderPaidEvent, { key: "shipped", timeout: 60000 });');
  });

  it("gives what a workflow returns as fields to choose from, not as code to read (R35)", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^Rendre/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Rendre · Rendre" });
    const given = drawer.getByRole("region", { name: "Rendu" });
    const refunded = given.getByRole("group", { name: "refunded", exact: true });
    await expect.element(refunded).toBeVisible();
    // Another field, with a reference to a name of the workflow.
    await given.getByRole("button", { name: "Ajouter un champ" }).click();
    const name = given.getByRole("textbox", { name: "Nom du champ" });
    await name.fill("order");
    await userEvent.keyboard("{Enter}");
    const value = given.getByRole("group", { name: "order", exact: true });
    await value.getByRole("combobox").fill("input.order_id");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("return { refunded: true, order: input.order_id };");
  });

  it("adds what a wait matches, from the fields of its event", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^shipped Attendre/ }).click();
    const drawer = screen.getByRole("complementary", { name: "shipped · Attendre" });
    const match = drawer.getByRole("region", { name: "Correspondance" });
    await match.getByRole("button", { name: "Ajouter un champ" }).click();
    // The fields of the event, in a menu open at once: one is chosen, then given its value.
    await expect.element(match.getByRole("combobox", { name: "Nom du champ" })).toHaveValue("");
    await screen.getByRole("option", { name: "order_id" }).click();
    const value = match.getByRole("group", { name: "order_id", exact: true });
    await value.getByRole("combobox").fill("input.order_id");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain(
        'await waitFor(orderShippedEvent, { key: "shipped", timeout: 60000, match: { order_id: input.order_id } });',
      );
    expect(formats).toHaveLength(1);
  });

  it("offers the fields of the event the wait names, not of another event of the same local name", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        HttpResponse.json({
          branch: "main",
          head: HEAD,
          truncated: false,
          problems: [],
          elements: [
            {
              kind: "event",
              path: "apps/api/src/billing/events/order-archived.event.ts",
              at: { from: 0, to: 10, line: 1, endLine: 1 },
              declaredAs: "orderShippedEvent",
              name: "order.archived",
              fields: ["archived_at"],
            },
            {
              kind: "event",
              path: "apps/api/src/orders/events/order-shipped.event.ts",
              at: { from: 0, to: 10, line: 1, endLine: 1 },
              declaredAs: "orderShippedEvent",
              name: "order.shipped",
              fields: ["order_id"],
            },
          ],
        }),
      ),
    );
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^shipped Attendre/ }).click();
    const match = screen
      .getByRole("complementary", { name: "shipped · Attendre" })
      .getByRole("region", { name: "Correspondance" });
    await match.getByRole("button", { name: "Ajouter un champ" }).click();
    await expect
      .poll(() =>
        screen
          .getByRole("listbox")
          .getByRole("option")
          .elements()
          .map((option) => option.textContent),
      )
      .toEqual(["order_id"]);
  });

  // A name typed went after the one offered: `order_idtracking` (test of 2026-12-13). None is
  // offered any more: the menu starts empty (feedback PDF p. 18, #521).
  it("starts the name of a field empty and focused, a name typed its own", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^shipped Attendre/ }).click();
    const match = screen
      .getByRole("complementary", { name: "shipped · Attendre" })
      .getByRole("region", { name: "Correspondance" });
    await match.getByRole("button", { name: "Ajouter un champ" }).click();
    const name = match.getByRole("combobox", { name: "Nom du champ" });
    await expect.element(name).toHaveValue("");
    await expect.element(name).toHaveFocus();
    await userEvent.keyboard("tracking");
    await expect.element(name).toHaveValue("tracking");
  });

  it("writes the method, the address and the body of an HTTP step, with the names of its method", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    await drawer.getByRole("combobox", { name: "Méthode" }).selectOptions("PUT");
    await expect.poll(() => formats.at(-1), SOON).toContain('method: "PUT"');
    expect(formats).toHaveLength(1);

    const address = drawer.getByRole("group", { name: "Adresse", exact: true });
    await expect
      .element(address.getByRole("textbox"))
      .toHaveValue("https://carrier.example/labels");
    await address.getByRole("textbox").fill("https://carrier.example/v2/labels");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('url: "https://carrier.example/v2/labels"');
    // Read again before the next edit.
    await expect
      .element(screen.getByRole("button", { name: /^label Appel HTTP PUT .*v2\/labels/ }), SOON)
      .toBeVisible();
    expect(formats).toHaveLength(2);

    // A name neither label() nor run has. (Run's input is given to label() since J13.)
    await address.getByRole("button", { name: "Référence" }).click();
    await address.getByRole("combobox").fill("nowhere.order_id");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(drawer.getByText("L'adresse : nowhere n'est pas un nom connu à cet endroit."), SOON)
      .toBeVisible();
    expect(formats).toHaveLength(2);

    const body = drawer.getByRole("region", { name: "Corps" });
    await body.getByRole("button", { name: "Ajouter un champ" }).click();
    await body.getByRole("textbox", { name: "Nom du champ" }).fill("weight");
    await userEvent.keyboard("{Enter}");
    const weight = body.getByRole("group", { name: "weight", exact: true });
    await weight.getByRole("button", { name: "Valeur fixe" }).click();
    await weight.getByRole("combobox", { name: "weight : son type" }).selectOptions("number");
    // Not a number: said here, before the writer.
    await weight.getByRole("textbox").fill("2.5kg");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(
        weight.getByText("Un nombre s'écrit en chiffres, avec une virgule ou un point : 2,5."),
      )
      .toBeVisible();
    await weight.getByRole("textbox").fill("12345678901234567890");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(weight.getByText("Ce nombre est trop grand : écrivez-le en expression."))
      .toBeVisible();
    expect(formats).toHaveLength(2);
    // A comma, as written in French.
    await weight.getByRole("textbox").fill("2,5");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain("body: { weight: 2.5 }");
    expect(formats).toHaveLength(3);
  });

  it("writes the body of an HTTP step as JSON, nested, then takes it off (V2-organigramme)", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const body = drawer.getByRole("region", { name: "Corps" });
    const sides = body.getByRole("group", { name: "Édition du corps" });
    // No body yet: it opens on its fields.
    await expect
      .element(sides.getByRole("button", { name: "Champs" }))
      .toHaveAttribute("aria-pressed", "true");
    await sides.getByRole("button", { name: "JSON" }).click();
    const code = body.getByRole("textbox", { name: "Corps en JSON" });
    await expect.element(code).toHaveValue("");

    // Not closed: said by the writer, and nothing is written.
    await code.fill("{ parcel: { weight: 2.5 }");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect
      .element(body.getByText("Le corps : l'expression ne se lit pas."), SOON)
      .toBeVisible();
    expect(formats).toHaveLength(0);

    await code.fill('{ parcel: { weight: 2.5 }, tags: ["fragile"] }');
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('body: { parcel: { weight: 2.5 }, tags: ["fragile"] }');
    expect(formats).toHaveLength(1);
    // Read again: one field a line, as the fields side has them.
    await expect
      .element(code, SOON)
      .toHaveValue('{\n  parcel: { weight: 2.5 },\n  tags: ["fragile"],\n}');
    await sides.getByRole("button", { name: "Champs" }).click();
    await expect.element(body.getByRole("group", { name: "parcel", exact: true })).toBeVisible();
    await expect.element(body.getByRole("group", { name: "tags", exact: true })).toBeVisible();

    // Emptied, then left: the request sends no body.
    await sides.getByRole("button", { name: "JSON" }).click();
    await code.fill("");
    await userEvent.keyboard("{Tab}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('httpRequest({ method: "POST", url: "https://carrier.example/labels" })');
    expect(formats).toHaveLength(2);
  });

  it("opens the body of an HTTP step on its JSON side when fields cannot say it", async () => {
    served.shipOrder = TEXT.replace(
      'url: "https://carrier.example/labels" }',
      'url: "https://carrier.example/labels", body: ["fragile"] }',
    );
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const body = screen
      .getByRole("complementary", { name: "label · Appel HTTP" })
      .getByRole("region", { name: "Corps" });
    await expect
      .element(body.getByRole("textbox", { name: "Corps en JSON" }))
      .toHaveValue('["fragile"]');
    await body
      .getByRole("group", { name: "Édition du corps" })
      .getByRole("button", { name: "Champs" })
      .click();
    await expect
      .element(body.getByText("Le corps n'est pas écrit champ par champ : modifiez-le en JSON."))
      .toBeVisible();
    expect(formats).toHaveLength(0);
  });

  it("writes what an emission sends and the headers of a request as JSON (V2-organigramme)", async () => {
    const { screen, sent } = await emission();
    await sent
      .getByRole("group", { name: "Édition des données envoyées" })
      .getByRole("button", { name: "JSON" })
      .click();
    const data = sent.getByRole("textbox", { name: "Données envoyées en JSON" });
    await expect.element(data).toHaveValue("{\n  order_id: input.order_id,\n}");
    await data.fill('{ order_id: input.order_id, retry: { after: "1h" } }');
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain(
        'await emit("shipping.failed", { order_id: input.order_id, retry: { after: "1h" } });',
      );
    expect(formats).toHaveLength(1);
    await expect
      .element(data, SOON)
      .toHaveValue('{\n  order_id: input.order_id,\n  retry: { after: "1h" },\n}');
    // Emptied, then left: an emission still sends something.
    await data.fill("");
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => formats.at(-1), SOON).toContain('await emit("shipping.failed", {});');
    expect(formats).toHaveLength(2);
    await expect.element(data, SOON).toHaveValue("{}");

    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const headers = screen
      .getByRole("complementary", { name: "label · Appel HTTP" })
      .getByRole("region", { name: "En-têtes" });
    await headers
      .getByRole("group", { name: "Édition des en-têtes" })
      .getByRole("button", { name: "JSON" })
      .click();
    await headers.getByRole("textbox", { name: "En-têtes en JSON" }).fill('{ Accept: "text/csv" }');
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain(
        'httpRequest({ method: "POST", url: "https://carrier.example/labels", headers: { Accept: "text/csv" } })',
      );
    expect(formats).toHaveLength(3);
  });

  it("writes what a wait matches as JSON (V2-organigramme)", async () => {
    const screen = await open(REFUND_ORDER);
    await screen.getByRole("button", { name: /^shipped Attendre/ }).click();
    const match = screen
      .getByRole("complementary", { name: "shipped · Attendre" })
      .getByRole("region", { name: "Correspondance" });
    await match
      .getByRole("group", { name: "Édition de la correspondance" })
      .getByRole("button", { name: "JSON" })
      .click();
    const code = match.getByRole("textbox", { name: "Correspondance en JSON" });
    await expect.element(code).toHaveValue("");
    await code.fill("{ order_id: input.order_id }");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain(
        'await waitFor(orderShippedEvent, { key: "shipped", timeout: 60000, match: { order_id: input.order_id } });',
      );
    expect(formats).toHaveLength(1);
  });

  it("opens what an emission sends on its JSON side when fields cannot say it", async () => {
    served.shipOrder = TEXT.replace(
      'emit("shipping.failed", { order_id: input.order_id })',
      'emit("shipping.failed", input)',
    );
    const screen = await open();
    await screen.getByRole("button", { name: /^Émettre/ }).click();
    const sent = screen
      .getByRole("complementary", { name: "Émettre · Émettre" })
      .getByRole("region", { name: "Données envoyées" });
    await expect
      .element(sent.getByRole("textbox", { name: "Données envoyées en JSON" }))
      .toHaveValue("input");
    await sent
      .getByRole("group", { name: "Édition des données envoyées" })
      .getByRole("button", { name: "Champs" })
      .click();
    await expect
      .element(
        sent.getByText("Ces données ne sont pas écrites champ par champ : modifiez-les en JSON."),
      )
      .toBeVisible();
    expect(formats).toHaveLength(0);
  });

  it("writes the inputs of a step's call under its parameters, with the names of the call's place", async () => {
    served.chargeOrder = CHARGE.replace(
      "await this.charge();",
      "await this.charge(input.order_id);",
    ).replace("async charge() {}", "async charge(orderId: string, amount?: number) {}");
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /^charge Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "charge · Étape de code" });
    const inputs = drawer.getByRole("region", { name: "Entrées" });
    const orderId = inputs.getByRole("group", { name: "orderId", exact: true });
    await expect.element(orderId.getByRole("combobox")).toHaveValue("input.order_id");
    await expect.element(orderId.getByRole("combobox")).toHaveAccessibleDescription("Type string");

    // Left out by the call: given after the last input.
    const amount = inputs.getByRole("group", { name: "amount", exact: true });
    await expect.element(amount.getByRole("combobox")).toHaveValue("");
    await amount.getByRole("button", { name: "Valeur fixe" }).click();
    await amount.getByRole("textbox").fill("250");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("await this.charge(input.order_id, 250);");
    await expect.poll(() => saves.at(-1), SOON).toContain("this.charge(input.order_id, 250)");
    expect(formats).toHaveLength(1);

    // The parameter is a name of the method, not of the place of the call.
    await orderId.getByRole("combobox").fill("orderId");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(
        drawer.getByText("L'entrée orderId : orderId n'est pas un nom connu à cet endroit."),
        SOON,
      )
      .toBeVisible();
    expect(formats).toHaveLength(1);
  });

  it("shows the inputs of a function by their place, and inputs written otherwise as code", async () => {
    served.chargeOrder = CHARGE.replace(
      'import { Step } from "@repo/workflow";',
      'import { Step } from "@repo/workflow";\nimport { Invoices } from "#src/billing/functions/invoices.function";',
    )
      .replace(
        "  async run(",
        "  constructor(private readonly invoices: Invoices) {}\n\n  async run(",
      )
      .replace(
        "await this.charge();",
        "await this.invoices.send(input.order_id);\n    await this.charge(...[input.order_id]);",
      )
      .replace("async charge() {}", "async charge(orderId: string) {}");
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /^invoices.send Fonction/ }).click();
    const sent = screen
      .getByRole("complementary", { name: "invoices.send · Fonction" })
      .getByRole("region", { name: "Entrées" });
    await expect
      .element(
        sent.getByText(
          "Par leur place : les noms des paramètres sont dans le fichier de la fonction.",
        ),
      )
      .toBeVisible();
    const first = sent.getByRole("group", { name: "Entrée 1", exact: true });
    await expect.element(first.getByRole("combobox")).toHaveValue("input.order_id");
    await first.getByRole("button", { name: "Expression" }).click();
    await first.getByRole("textbox").fill("input.order_id.trim()");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("await this.invoices.send(input.order_id.trim());");

    await screen.getByRole("button", { name: /^charge Étape de code/ }).click();
    const charged = screen
      .getByRole("complementary", { name: "charge · Étape de code" })
      .getByRole("region", { name: "Entrées" });
    await expect
      .element(
        charged.getByText("Écrit en code : (...[input.order_id]). Modifiez-les dans la vue Code."),
      )
      .toBeVisible();
    await expect.element(charged.getByRole("group")).not.toBeInTheDocument();
  });

  it("names the inputs of a function's step by the parameters the index knows, and gives one the call leaves out", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          {
            kind: "function",
            path: "apps/api/src/billing/functions/invoices.function.ts",
            at: AT,
            declaredAs: "Invoices",
            slug: "invoices",
            steps: [
              {
                method: "send",
                at: AT,
                parameters: [
                  { name: "orderId", type: "string" },
                  { name: "copies", type: "number" },
                ],
              },
            ],
          },
        ]),
      ),
    );
    served.chargeOrder = CHARGE.replace(
      'import { Step } from "@repo/workflow";',
      'import { Step } from "@repo/workflow";\nimport { Invoices } from "#src/billing/functions/invoices.function";',
    )
      .replace(
        "  async run(",
        "  constructor(private readonly invoices: Invoices) {}\n\n  async run(",
      )
      .replace("await this.charge();", "await this.invoices.send();");
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /^invoices.send Fonction/ }).click();
    const inputs = screen
      .getByRole("complementary", { name: "invoices.send · Fonction" })
      .getByRole("region", { name: "Entrées" });
    const orderId = inputs.getByRole("group", { name: "orderId", exact: true });
    await expect.element(orderId.getByRole("combobox")).toHaveValue("");
    await expect.element(orderId.getByRole("combobox")).toHaveAccessibleDescription("Type string");
    await expect
      .element(inputs.getByRole("group", { name: "copies", exact: true }))
      .toBeInTheDocument();
    await expect.element(inputs.getByText(/^Par leur place/)).not.toBeInTheDocument();

    await orderId.getByRole("combobox").fill("input.order_id");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain("await this.invoices.send(input.order_id);");
  });

  it("gives an input the control of the type of its parameter: yes or no, a text of its union, a Date, a number (P15)", async () => {
    served.chargeOrder = CHARGE.replace(
      "await this.charge();",
      'await this.charge(input.order_id, false, "low");',
    ).replace(
      "async charge() {}",
      'async charge(orderId: string, express: boolean, priority: "low" | "high", at?: Date, copies?: number) {}',
    );
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /^charge Étape de code/ }).click();
    const inputs = screen
      .getByRole("complementary", { name: "charge · Étape de code" })
      .getByRole("region", { name: "Entrées" });

    // A yes or no shows as one, and a click writes the other.
    const express = inputs.getByRole("group", { name: "express", exact: true });
    await expect
      .element(express.getByRole("button", { name: "Non" }))
      .toHaveAttribute("aria-pressed", "true");
    await express.getByRole("button", { name: "Oui" }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await this.charge(input.order_id, true, "low");');

    // A text of the union shows in its list, and another picked is written.
    const priority = inputs
      .getByRole("group", { name: "priority", exact: true })
      .getByRole("combobox", { name: "priority", exact: true });
    await expect.element(priority, SOON).toHaveValue("low");
    await expect
      .poll(() => [...priority.element().querySelectorAll("option")].map((option) => option.text))
      .toEqual(["low", "high"]);
    await priority.selectOptions("high");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await this.charge(input.order_id, true, "high");');

    // A Date the call leaves out: the field of a moment, written new Date("…Z") after the last.
    const at = inputs.getByRole("group", { name: "at", exact: true });
    await expect
      .element(at.getByRole("combobox", { name: "at : son type" }), SOON)
      .toHaveValue("moment");
    await at.getByRole("textbox", { name: "at", exact: true }).fill("2026-12-09T18:05");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain(
        'await this.charge(input.order_id, true, "high", new Date("2026-12-09T18:05:00Z"));',
      );

    // A number has no control of its own: a reference to give, and Nombre once fixed.
    const copies = inputs.getByRole("group", { name: "copies", exact: true });
    await expect
      .element(copies.getByRole("button", { name: "Référence" }), SOON)
      .toHaveAttribute("aria-pressed", "true");
    await copies.getByRole("button", { name: "Valeur fixe" }).click();
    await expect
      .element(copies.getByRole("textbox", { name: "copies", exact: true }))
      .toBeVisible();
    expect(copies.getByRole("combobox", { name: "copies : son type" }).query()).toBeNull();
    expect(formats).toHaveLength(3);
  });

  it("gives an input of a function's step the control of its type once the index of the project is read (P15)", async () => {
    let read = () => {};
    const index = new Promise<void>((resolve) => {
      read = resolve;
    });
    worker.use(
      http.get("*/projects/:projectId/repository/index", async () => {
        await index;
        return indexOf([
          ...INDEXED,
          {
            kind: "function",
            path: "apps/api/src/billing/functions/invoices.function.ts",
            at: AT,
            declaredAs: "Invoices",
            slug: "invoices",
            steps: [
              {
                method: "send",
                at: AT,
                parameters: [
                  { name: "orderId", type: "string" },
                  { name: "priority", type: '"low" | "high"' },
                  { name: "paid", type: "boolean" },
                ],
              },
            ],
          },
        ]);
      }),
    );
    served.chargeOrder = CHARGE.replace(
      'import { Step } from "@repo/workflow";',
      'import { Step } from "@repo/workflow";\nimport { Invoices } from "#src/billing/functions/invoices.function";',
    )
      .replace(
        "  async run(",
        "  constructor(private readonly invoices: Invoices) {}\n\n  async run(",
      )
      .replace("await this.charge();", 'await this.invoices.send(input.order_id, "low");');
    const screen = await open(CHARGE_ORDER);
    await screen.getByRole("button", { name: /^invoices.send Fonction/ }).click();
    const inputs = screen
      .getByRole("complementary", { name: "invoices.send · Fonction" })
      .getByRole("region", { name: "Entrées" });
    // By their place while the index is not read: a text, with no type.
    await expect.element(inputs.getByText(/^Par leur place/)).toBeVisible();
    await expect
      .element(
        inputs
          .getByRole("group", { name: "Entrée 2", exact: true })
          .getByRole("combobox", { name: "Entrée 2 : son type" }),
      )
      .toHaveValue("text");

    // Read, its type gives the same value its list, and one left out its own control.
    read();
    const priority = inputs
      .getByRole("group", { name: "priority", exact: true })
      .getByRole("combobox", { name: "priority", exact: true });
    await expect.element(priority, SOON).toHaveValue("low");
    const paid = inputs.getByRole("group", { name: "paid", exact: true });
    await expect
      .element(paid.getByRole("combobox", { name: "paid : son type" }))
      .toHaveValue("boolean");
    await paid.getByRole("button", { name: "Non" }).click();
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('await this.invoices.send(input.order_id, "low", false);');
    await expect
      .poll(() => saves.at(-1), SOON)
      .toContain('this.invoices.send(input.order_id, "low", false)');
  });

  it("offers the headers a step may send, not those the engine sends", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const headers = screen
      .getByRole("complementary", { name: "label · Appel HTTP" })
      .getByRole("region", { name: "En-têtes" });
    await headers.getByRole("button", { name: "Ajouter un champ" }).click();
    const name = headers.getByRole("combobox", { name: "Nom du champ" });
    await expect.element(name).toHaveValue("");
    await name.fill("t");
    await expect.element(screen.getByRole("option", { name: "Accept" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Content-Type" }).query()).toBeNull();
    expect(screen.getByRole("option", { name: "Idempotency-Key" }).query()).toBeNull();
  });

  it("goes to a header the step sends already, chosen in other letters", async () => {
    served.shipOrder = TEXT.replace(
      'url: "https://carrier.example/labels" }',
      'url: "https://carrier.example/labels", headers: { Accept: "application/json" } }',
    );
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const headers = screen
      .getByRole("complementary", { name: "label · Appel HTTP" })
      .getByRole("region", { name: "En-têtes" });
    await expect.element(headers.getByRole("group", { name: "Accept", exact: true })).toBeVisible();
    await headers.getByRole("button", { name: "Ajouter un champ" }).click();
    const name = headers.getByRole("combobox", { name: "Nom du champ" });
    // The one it sends is not offered, in any letters.
    await expect.element(screen.getByRole("option", { name: "Authorization" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Accept" }).query()).toBeNull();
    await name.fill("accept");
    await userEvent.keyboard("{Enter}");
    // Chosen anyway, it is the one there: changed where it is, not added twice.
    await expect.element(name).not.toBeInTheDocument();
    expect(headers.getByRole("group", { name: "accept", exact: true }).query()).toBeNull();
    expect(
      headers
        .getByRole("group", { name: "Accept", exact: true })
        .element()
        .contains(document.activeElement),
    ).toBe(true);
    expect(served.formatRequests).toBe(0);
  });

  it("writes a method picked after a key that moved nothing", async () => {
    served.shipOrder = TEXT.replace('method: "POST"', 'method: "OPTIONS"');
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const method = drawer.getByRole("combobox", { name: "Méthode" });
    await method.click();
    await userEvent.keyboard("{Escape}");
    // The last method already: End moves nothing.
    await userEvent.keyboard("{End}");
    await expect.element(method).toHaveValue("OPTIONS");
    await method.selectOptions("GET");
    await expect.poll(() => formats.at(-1), SOON).toContain('method: "GET"');
    expect(formats).toHaveLength(1);
  });

  it("chooses a method with the keyboard, written when the list is left", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const method = drawer.getByRole("combobox", { name: "Méthode" });
    await method.click();
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await expect.element(method).toHaveValue("PATCH");
    expect(served.formatRequests).toBe(0);
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => formats.at(-1), SOON).toContain('method: "PATCH"');
    expect(formats).toHaveLength(1);
  });

  it("writes two methods chosen in a row in turn, the last one shown", async () => {
    const release = holdFormat();
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const method = drawer.getByRole("combobox", { name: "Méthode" });
    await method.selectOptions("PUT");
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    await method.selectOptions("DELETE");
    await expect.element(method).toHaveValue("DELETE");
    release();
    await expect.poll(() => formats.at(-1), SOON).toContain('method: "DELETE"');
    expect(formats.map((text) => /method: "(\w+)"/.exec(text)?.[1])).toEqual(["PUT", "DELETE"]);
    await expect
      .element(screen.getByRole("button", { name: /^label Appel HTTP DELETE / }), SOON)
      .toBeVisible();
    await expect.element(method).toHaveValue("DELETE");
  });

  it("shows a method written outside the list as it is", async () => {
    served.shipOrder = TEXT.replace('method: "POST"', 'method: "post"');
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    await expect.element(drawer.getByRole("combobox", { name: "Méthode" })).toHaveValue("post");
  });

  it("offers the signed-in user to a workflow that takes it, and gives it to its run (ADR 0069)", async () => {
    served.watchOrder = WATCH.replace(
      "export class WatchOrderWorkflow {",
      "export class WatchOrderWorkflow implements WorkflowRun<Input, unknown, CurrentUser> {",
    ).replace(
      "import { emit,",
      `import { type CurrentUser } from "#src/apps/user.guard";\nimport { emit,`,
    );
    const screen = await open(WATCH_ORDER);
    await screen.getByRole("button", { name: /Émettre/ }).click();
    const drawer = screen.getByRole("complementary", { name: /· Émettre$/ });
    const orderId = drawer
      .getByRole("region", { name: "Données envoyées" })
      .getByRole("group", { name: "order_id", exact: true });

    await orderId.getByRole("combobox").fill("currentUser");

    const group = screen.getByRole("group", { name: "Utilisateur connecté" });
    await expect.element(group.getByRole("option", { name: /^currentUser\.id / })).toBeVisible();
    await expect.element(group.getByRole("option", { name: /^currentUser\.name / })).toBeVisible();
    await expect.element(group.getByRole("option", { name: /^currentUser\.role / })).toBeVisible();
    await group.getByRole("option", { name: /^currentUser\.id / }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain("{ order_id: currentUser.id }");
    expect(formats.at(-1)).toContain("run(input: { order_id: string }, currentUser: CurrentUser)");
  });
});
