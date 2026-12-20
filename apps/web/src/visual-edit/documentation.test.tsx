// The documentation of a workflow, written as it is typed (V2-workflow-reglages).
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { http } from "msw";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { confirmGiveUp, giveUpDraft } from "#src/testing";
import {
  AT,
  INDEXED,
  PAY,
  PAY_ORDER,
  REFUND_ORDER,
  SHIP_ORDER,
  SOON,
  TEXT,
  code,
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

describe("the documentation of a workflow, written as it is typed (V2-workflow-reglages)", () => {
  /** The documentation tab of a workflow, its source, and what the rows of the menu « Lien » say. */
  const documentation = async (path = PAY_ORDER) => {
    const screen = await open(path);
    await screen.getByRole("tab", { name: "Documentation" }).click();
    const rows = () =>
      screen
        .getByRole("menuitem")
        .elements()
        .map((item) => item.textContent);
    return { screen, source: screen.getByRole("textbox", { name: "Source" }), rows };
  };
  /** Enough events in the index for the list of « Lien » to scroll. */
  const longList = () => {
    const many = Array.from({ length: 24 }, (_, at) => ({
      kind: "event",
      path: `apps/api/src/orders/events/extra-${at}.event.ts`,
      at: AT,
      declaredAs: `extra${at}Event`,
      name: `order.extra_${String(at).padStart(2, "0")}`,
      fields: [],
    }));
    worker.use(
      http.get("*/projects/:projectId/repository/index", () => indexOf([...INDEXED, ...many])),
    );
  };

  it("writes once the typing stops, once, and says nothing of it but what goes wrong", async () => {
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("abc");
    await pause(300);
    expect(served.formatRequests).toBe(0);
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    await pause(1000);
    expect(served.formatRequests).toBe(1);
    expect(formats.at(-1)).toContain('description: "abc",');
    // The header says the draft is saved: the panel announces nothing of its own.
    const panel = screen.getByRole("tabpanel", { name: "Documentation" });
    expect(panel.getByRole("status").query()).toBeNull();
  });

  it("draws the text that waits in its empty source as its label, a muted text at 4.5:1", async () => {
    const { source } = await documentation();
    const field = source.element() as HTMLTextAreaElement;
    expect(field.placeholder).toBe("# Ce que fait ce workflow");
    const label = document.querySelector(`label[for="${field.id}"]`)!;
    expect(getComputedStyle(field, "::placeholder").color).toBe(getComputedStyle(label).color);
  });

  it("writes a mark of its bar with what was typed before it, in one write", async () => {
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("Payer ");
    await screen.getByRole("button", { name: "Gras" }).click();
    await expect.poll(() => formats.at(-1), SOON).toContain('description: "Payer **gras**",');
    await pause(1000);
    expect(served.formatRequests).toBe(1);
    // The source keeps the focus, the word to replace chosen.
    expect(document.activeElement).toBe(source.element());
  });

  it("writes a mark of its bar reached with the keyboard with what was typed before it, in one write", async () => {
    const { source } = await documentation();
    await source.click();
    await userEvent.keyboard("Payer ");
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("Titre");
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("Gras");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => formats.at(-1), SOON).toContain('description: "Payer **gras**",');
    await pause(1000);
    expect(served.formatRequests).toBe(1);
    expect(document.activeElement).toBe(source.element());
  });

  it("goes through its bar with the arrows, one stop of the keyboard, its groups apart", async () => {
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("Titre");
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("Gras");
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => document.activeElement).toBe(source.element());
    const bar = screen.getByRole("toolbar", { name: "Mise en forme" });
    expect(bar.getByRole("separator").elements()).toHaveLength(3);
  });

  it("chooses the address to type of a link to the web", async () => {
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("Voir ");
    await screen.getByRole("button", { name: "Lien" }).click();
    await screen.getByRole("menuitem", { name: "Adresse web…" }).click();
    await expect.poll(() => document.activeElement).toBe(source.element());
    await userEvent.keyboard("https://exemple.fr");
    await expect.element(source).toHaveValue("Voir [texte](https://exemple.fr)");
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('description: "Voir [texte](https://exemple.fr)",');
  });

  it("finds an element of the project by its name with the keyboard, and links it", async () => {
    const { screen, source, rows } = await documentation();
    await source.click();
    await userEvent.keyboard("Voir ");
    const lien = screen.getByRole("button", { name: "Lien" });
    const search = screen.getByRole("searchbox", { name: "Chercher un élément du projet" });
    // Opened, it takes what is typed; Échap closes it, the focus back in the source.
    (lien.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.activeElement).toBe(search.element());
    await expect.element(screen.getByText("Vers un élément du projet")).toBeVisible();
    await expect.element(search).toHaveAttribute("placeholder", "Chercher un élément");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.activeElement).toBe(source.element());

    (lien.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.activeElement).toBe(search.element());
    await userEvent.keyboard("order.sh");
    await expect.poll(rows).toEqual(["order.shipped", "Adresse web…"]);
    // The first row that holds what is typed is the one Entrée puts in.
    await userEvent.keyboard("{Enter}");
    await expect.element(source).toHaveValue("Voir [order.shipped](event:order.shipped)");
    await expect.poll(() => document.activeElement).toBe(source.element());
    await expect
      .poll(() => formats.at(-1), SOON)
      .toContain('description: "Voir [order.shipped](event:order.shipped)",');
  });

  it("finds an element of the project by what its row says beside its name", async () => {
    const { screen, source, rows } = await documentation();
    await source.click();
    const lien = screen.getByRole("button", { name: "Lien" });
    const search = screen.getByRole("searchbox", { name: "Chercher un élément du projet" });
    // The name of a workflow, beside its slug.
    await lien.click();
    await expect.poll(() => document.activeElement).toBe(search.element());
    await userEvent.keyboard("Débiter");
    await expect.poll(rows).toEqual(["charge-orderDébiter une commande", "Adresse web…"]);
    await userEvent.keyboard("{Enter}");
    await expect.element(source).toHaveValue("[charge-order](workflow:charge-order)");
    // The workflow of a route, beside its method and path.
    await lien.click();
    await expect.poll(() => document.activeElement).toBe(search.element());
    await userEvent.keyboard("charge-order");
    await expect
      .poll(rows)
      .toEqual(["charge-orderDébiter une commande", "POST /chargecharge-order", "Adresse web…"]);
    await userEvent.keyboard("{Escape}");
  });

  it("finds an element by its name or by what its row says, never by the two run together", async () => {
    // A workflow whose slug ends as an event's name starts, its name next: « order P… ».
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          {
            kind: "workflow",
            path: "apps/api/src/orders/workflows/fulfill-order.workflow.ts",
            at: AT,
            slug: "fulfill-order",
            name: "Préparer et expédier une commande",
            version: 1,
            trigger: { type: "manual" },
            emits: [],
            waits: [],
          },
        ]),
      ),
    );
    const { screen, source, rows } = await documentation();
    await source.click();
    await screen.getByRole("button", { name: "Lien" }).click();
    const search = screen.getByRole("searchbox", { name: "Chercher un élément du projet" });
    await expect.poll(() => document.activeElement).toBe(search.element());
    await userEvent.keyboard("order.p");
    await expect.poll(rows).toEqual(["order.paid", "Adresse web…"]);
    await userEvent.keyboard("{Enter}");
    await expect.element(source).toHaveValue("[order.paid](event:order.paid)");
    // A word of its name alone still finds the workflow.
    await screen.getByRole("button", { name: "Lien" }).click();
    await expect.poll(() => document.activeElement).toBe(search.element());
    await userEvent.keyboard("Préparer");
    await expect
      .poll(rows)
      .toEqual(["fulfill-orderPréparer et expédier une commande", "Adresse web…"]);
    await userEvent.keyboard("{Escape}");
  });

  it("keeps « Adresse web… » whatever is searched, the one row Entrée chooses when no element matches", async () => {
    const { screen, source, rows } = await documentation();
    await source.click();
    await userEvent.keyboard("Voir ");
    await screen.getByRole("button", { name: "Lien" }).click();
    const search = screen.getByRole("searchbox", { name: "Chercher un élément du projet" });
    await expect.poll(() => document.activeElement).toBe(search.element());
    await userEvent.keyboard("order");
    await expect.poll(() => rows().at(-1)).toBe("Adresse web…");
    expect(rows().length).toBeGreaterThan(1);
    await userEvent.keyboard("{Control>}a{/Control}zzzz");
    await expect.poll(rows).toEqual(["Adresse web…"]);
    await expect.element(screen.getByText("Aucun élément ne correspond.")).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.activeElement).toBe(source.element());
    await expect.element(source).toHaveValue("Voir [texte](https://)");
    await userEvent.keyboard("https://exemple.fr");
    await expect.element(source).toHaveValue("Voir [texte](https://exemple.fr)");
  });

  it("leaves the menu « Lien » with Tab from its search, the focus back in the source", async () => {
    // A scroller Chromium would make a stop of Tab.
    longList();
    const { screen, source } = await documentation();
    await source.click();
    await screen.getByRole("button", { name: "Lien" }).click();
    const search = screen.getByRole("searchbox", { name: "Chercher un élément du projet" });
    await expect.poll(() => document.activeElement).toBe(search.element());
    await expect
      .element(screen.getByRole("menuitem", { name: /order\.extra_23/ }))
      .toBeInTheDocument();
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => document.activeElement).toBe(source.element());
    await expect.poll(() => document.querySelector('[role="menu"]')).toBeNull();
  });

  it("keeps « Adresse web… » in sight under the elements of a long list, and the row the arrows choose above it", async () => {
    longList();
    const { screen, source } = await documentation();
    await source.click();
    await screen.getByRole("button", { name: "Lien" }).click();
    const search = screen.getByRole("searchbox", { name: "Chercher un élément du projet" });
    await expect.poll(() => document.activeElement).toBe(search.element());
    await expect
      .element(screen.getByRole("menuitem", { name: /order\.extra_23/ }))
      .toBeInTheDocument();
    /**
     * The rows drawn at the top and the bottom edge of `row`, a few pixels from its start: `row`
     * when it is drawn whole, else what is drawn over one of its edges.
     */
    const seen = (row: Element) => {
      const at = row.getBoundingClientRect();
      const [top, bottom] = [at.top + 1, at.bottom - 1].map((y) =>
        document.elementFromPoint(at.x + 10, y)?.closest('[role="menuitem"]'),
      );
      return top === row ? bottom : top;
    };
    const web = screen.getByRole("menuitem", { name: "Adresse web…" }).element();
    expect(seen(web)).toBe(web);
    const menu = web.closest('[role="menu"]');
    expect(menu).not.toBeNull();
    // A menu holds its groups and its rows, no other stop of the focus (axe:
    // aria-required-children).
    expect(menu!.querySelectorAll("[tabindex]:not([role])")).toHaveLength(0);
    // Each row the arrows choose is drawn whole, never under « Adresse web… ».
    const rows = screen.getByRole("menuitem").elements();
    const chosen = () => menu!.querySelector("[data-highlighted]");
    const visited = new Set<Element>();
    while (chosen() !== web) {
      const before = chosen();
      await userEvent.keyboard("{ArrowDown}");
      await expect.poll(chosen).not.toBe(before);
      const row = chosen()!;
      await expect.poll(() => seen(row)).toBe(row);
      visited.add(row);
      expect(visited.size).toBeLessThanOrEqual(rows.length);
    }
    expect(visited.size).toBeGreaterThanOrEqual(rows.length - 1);
    await userEvent.keyboard("{Escape}");
  });

  it("does not scroll the list of « Lien » when the arrows choose « Adresse web… », in sight already", async () => {
    longList();
    const { screen, source } = await documentation();
    await source.click();
    await screen.getByRole("button", { name: "Lien" }).click();
    const search = screen.getByRole("searchbox", { name: "Chercher un élément du projet" });
    await expect.poll(() => document.activeElement).toBe(search.element());
    const web = screen.getByRole("menuitem", { name: "Adresse web…" }).element();
    let list = web.parentElement;
    while (list && getComputedStyle(list).overflowY !== "auto") list = list.parentElement;
    expect(list).not.toBeNull();
    const chosen = () => list!.querySelector("[data-highlighted]");
    const first = screen.getByRole("menuitem").elements()[0];
    expect(list!.scrollTop).toBe(0);
    // Up from the search: the last row, « Adresse web… »; down, the first; up again.
    for (const [key, row] of [
      ["{ArrowUp}", web],
      ["{ArrowDown}", first],
      ["{ArrowUp}", web],
    ] as const) {
      await userEvent.keyboard(key);
      await expect.poll(chosen).toBe(row);
      await new Promise(requestAnimationFrame);
      expect(list!.scrollTop, key).toBe(0);
    }
    // Back to the first row from down the list, by Home or past « Adresse web… »: the list
    // scrolls back to its top, the label of the first row's group with it.
    const down = async () => {
      const before = chosen();
      await userEvent.keyboard("{ArrowDown}");
      await expect.poll(chosen).not.toBe(before);
    };
    for (const back of ["{Home}", "{ArrowDown}"]) {
      for (let count = 0; count < 10; count += 1) await down();
      await expect.poll(() => list!.scrollTop, { message: back }).toBeGreaterThan(0);
      if (back === "{ArrowDown}") {
        for (let count = 0; chosen() !== web && count < 40; count += 1) await down();
      }
      await userEvent.keyboard(back);
      await expect.poll(chosen, { message: back }).toBe(first);
      await expect.poll(() => list!.scrollTop, { message: back }).toBe(0);
    }
    // The label of the first group stays in sight.
    const label = list!.querySelector('[role="group"]')!.firstElementChild!;
    expect(label.textContent).toBe("Workflows");
    expect(label.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      list!.getBoundingClientRect().top,
    );
    await userEvent.keyboard("{Escape}");
  });

  it("keeps what the search of « Lien » holds when the focus comes back to it from the menu", async () => {
    const { screen, source, rows } = await documentation();
    await source.click();
    await screen.getByRole("button", { name: "Lien" }).click();
    const search = screen.getByRole("searchbox", { name: "Chercher un élément du projet" });
    await expect.poll(() => document.activeElement).toBe(search.element());
    await userEvent.keyboard("order");
    // After a press on a group's label, or on the heading, what is typed goes in the search,
    // after what it holds. The label of the menu, not the page of the sidebar of that name.
    await screen
      .getByRole("menu", { name: "Lien" })
      .getByText("Événements", { exact: true })
      .click();
    await userEvent.keyboard("x");
    await expect.element(search).toHaveValue("orderx");
    await expect.poll(rows).toEqual(["Adresse web…"]);
    await userEvent.keyboard("{Backspace}");
    await screen.getByText("Vers un élément du projet").click();
    await userEvent.keyboard(".s");
    await expect.element(search).toHaveValue("order.s");
    await userEvent.keyboard("{Escape}");
  });

  it("lets the mouse place the caret and choose the text of the search of « Lien »", async () => {
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("x");
    await screen.getByRole("button", { name: "Lien" }).click();
    const search = screen.getByRole("searchbox", { name: "Chercher un élément du projet" });
    await expect.poll(() => document.activeElement).toBe(search.element());
    await userEvent.keyboard("order");
    await userEvent.tripleClick(search);
    await userEvent.keyboard("POST /c");
    await expect.element(search).toHaveValue("POST /c");
    await expect.element(screen.getByRole("menuitem", { name: /POST \/charge/ })).toBeVisible();
    await userEvent.keyboard("{Escape}");
  });

  it("keeps each row of the menu « Lien » within it, its icon whole, and the names whole", async () => {
    // A slug of some length, its name a long hint.
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          {
            kind: "workflow",
            path: "apps/api/src/orders/workflows/fulfill-order.workflow.ts",
            at: AT,
            slug: "fulfill-order",
            name: "Préparer et expédier une commande payée",
            version: 1,
            trigger: { type: "manual" },
            emits: [],
            waits: [],
          },
        ]),
      ),
    );
    const { screen, source } = await documentation();
    await source.click();
    await screen.getByRole("button", { name: "Lien" }).click();
    const menu = screen.getByRole("menu");
    await expect.element(menu).toBeVisible();
    await document.fonts.ready;
    // The name keeps its width; its hint gives way.
    const fulfill = screen.getByRole("menuitem", { name: /^fulfill-order/ });
    await expect.element(fulfill).toBeVisible();
    const name = fulfill.element().querySelector(".font-mono")!;
    expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    // Cut, the hint is whole in its tooltip.
    const hint = fulfill.element().querySelector(".text-right")!;
    expect(hint.scrollWidth).toBeGreaterThan(hint.clientWidth);
    expect(hint.getAttribute("title")).toBe("Préparer et expédier une commande payée");
    // Its search says what it looks for in full.
    const search = screen
      .getByRole("searchbox", { name: "Chercher un élément du projet" })
      .element() as HTMLInputElement;
    const style = getComputedStyle(search);
    const measure = document.createElement("canvas").getContext("2d")!;
    measure.font = style.font;
    expect(measure.measureText(search.placeholder).width).toBeLessThanOrEqual(
      search.clientWidth -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight),
    );
    const list = menu.element();
    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
    const icons = [...list.querySelectorAll("[role=menuitem] svg")];
    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) {
      expect(icon.getBoundingClientRect().width).toBeGreaterThan(10);
    }
    const long = screen.getByRole("menuitem", { name: /^invoice\.reminded/ });
    await expect.element(long).toBeVisible();
    expect(long.element().getBoundingClientRect().right).toBeLessThanOrEqual(
      list.getBoundingClientRect().right,
    );
    await userEvent.keyboard("{Escape}");
  });

  it("keeps what is typed when its tab is left and taken again while it is written", async () => {
    const release = holdFormat();
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("Un");
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    await screen.getByRole("tab", { name: "Documentation" }).click();
    await expect.element(source).toHaveValue("Un");
    await source.click();
    await userEvent.keyboard("{Control>}{End}{/Control} deux");
    release();
    await expect.poll(() => formats.at(-1), SOON).toContain('description: "Un deux",');
    await expect.element(source).toHaveValue("Un deux");
  });

  it("writes nothing when it is left as the code says it, ended by a line end", async () => {
    served.shipOrder = TEXT.replace(
      'trigger: { type: "manual" } })',
      'trigger: { type: "manual" }, description: `\n# Titre\nTexte\n` })',
    );
    const { screen, source } = await documentation(SHIP_ORDER);
    await expect.element(screen.getByRole("heading", { name: "Titre" })).toBeVisible();
    await source.click();
    await screen.getByRole("heading", { name: "Aperçu" }).click();
    await pause(1200);
    expect(served.formatRequests).toBe(0);
  });

  it("says a documentation written in code, with no empty source for it", async () => {
    served.shipOrder = TEXT.replace(
      'trigger: { type: "manual" } })',
      `trigger: { type: "manual" }, description: \`Voir \${SLUG}\` })`,
    );
    const { screen } = await documentation(SHIP_ORDER);
    await expect.element(screen.getByText(/^Écrite en code/)).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Source" }).query()).toBeNull();
    expect(screen.getByText("Pas encore de documentation.").query()).toBeNull();
  });

  it("takes back the documentation of a draft given up, even to a text it wrote before", async () => {
    keepDrafts();
    const { screen, source } = await documentation();
    const aside = screen.getByRole("heading", { name: "Aperçu" });
    // Left once as the code says it: nothing to write.
    await source.click();
    await aside.click();
    await source.click();
    await userEvent.keyboard("a");
    await expect.poll(code, SOON).toContain('description: "a",');
    await userEvent.keyboard("{Backspace}");
    await expect.poll(() => formats.length, SOON).toBe(2);
    await expect.poll(code, SOON).not.toContain("description");
    await userEvent.keyboard("b");
    await expect.poll(() => saves.at(-1), SOON).toContain('description: "b",');

    await giveUpDraft(screen);
    await expect.poll(code, SOON).not.toContain("// formatted");
    await expect.element(source).toHaveValue("");
    await expect.element(screen.getByText("Pas encore de documentation.")).toBeVisible();
    // Left again: the text given up is not written back.
    await source.click();
    await aside.click();
    await pause(1000);
    expect(served.formatRequests).toBe(3);
  });

  it("gives up the draft with what its source wrote on the way to the button", async () => {
    const { drafts, holdDiscards } = keepDrafts();
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("a");
    await expect.poll(() => drafts.get(PAY_ORDER), SOON).toContain('description: "a",');
    await userEvent.keyboard("b");
    // The write the blur sends lands before the discard is done.
    const release = holdDiscards();
    await giveUpDraft(screen);
    await expect.poll(code, SOON).toContain('description: "ab",');
    release();

    await expect.poll(code, SOON).not.toContain("description");
    await pause(1200);
    expect(drafts.has(PAY_ORDER)).toBe(false);
    expect(code()).not.toContain("description");
    await expect.element(source).toHaveValue("");
  });

  it("gives up the draft once the write its source sent on the way to the button has landed", async () => {
    const { drafts } = keepDrafts();
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("a");
    await expect.poll(() => drafts.get(PAY_ORDER), SOON).toContain('description: "a",');
    // The formatter answers after a discard sent at once would.
    const release = holdFormat();
    await userEvent.keyboard("b");
    await giveUpDraft(screen);
    await pause(400);
    release();
    await expect.poll(code, SOON).not.toContain("description");
    await pause(1200);
    expect(drafts.has(PAY_ORDER)).toBe(false);
    expect(screen.getByText(/Le code a changé pendant la modification/).query()).toBeNull();
    await expect.element(source).toHaveValue("");
  });

  /**
   * « ab » on its way to the formatter, then « abc » given by the blur on the way to « Abandonner
   * le brouillon », queued behind it; the discard held a while, or not.
   */
  const giveUpQueued = async (holding: boolean) => {
    const { drafts, holdDiscards } = keepDrafts();
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("a");
    await expect.poll(() => drafts.get(PAY_ORDER), SOON).toContain('description: "a",');
    const release = holdFormat();
    await userEvent.keyboard("b");
    await expect.poll(() => served.formatRequests, SOON).toBe(2);
    await userEvent.keyboard("c");
    const discard = holding ? holdDiscards() : undefined;
    await giveUpDraft(screen);
    await pause(200);
    release();
    if (discard) {
      await pause(1500);
      discard();
    }
    await expect.poll(code, SOON).not.toContain("description");
    await pause(1200);
    expect(drafts.has(PAY_ORDER)).toBe(false);
    expect(code()).not.toContain("description");
    await expect.element(source).toHaveValue("");
    expect(screen.getByText(/Le code a changé pendant la modification/).query()).toBeNull();
  };

  // oxlint-disable-next-line vitest/expect-expect -- giveUpQueued asserts
  it("gives up the draft once what its source queued behind a write on its way has landed, the discard slow", async () => {
    await giveUpQueued(true);
  });

  // oxlint-disable-next-line vitest/expect-expect -- giveUpQueued asserts
  it("gives up the draft once what its source queued behind a write on its way has landed, the discard quick", async () => {
    await giveUpQueued(false);
  });

  it("gives up the draft with what its source holds, the button reached with the keyboard before the pause ends", async () => {
    const { drafts } = keepDrafts();
    const screen = await open(PAY_ORDER);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    await screen.getByRole("textbox", { name: "Nom" }).fill("Payer");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => drafts.get(PAY_ORDER), SOON).toContain('name: "Payer",');
    await screen.getByRole("tab", { name: "Documentation" }).click();
    const source = screen.getByRole("textbox", { name: "Source" });
    await source.click();
    // Through its bar, the tab, then the button: the field is left on the way.
    await userEvent.keyboard("x{Shift>}{Tab}{Tab}{Tab}{/Shift}");
    expect(document.activeElement?.textContent).toContain("Abandonner le brouillon");
    await userEvent.keyboard("{Enter}");
    await confirmGiveUp(screen);
    await expect.poll(code, SOON).toContain('name: "Payer une commande",');
    await pause(1500);
    expect(drafts.has(PAY_ORDER)).toBe(false);
    expect(code()).not.toContain("description");
    await expect.element(source).toHaveValue("");
    expect(screen.getByText(/Le code change encore/).query()).toBeNull();
    // Left again: what was given up is not written back.
    await source.click();
    await screen.getByRole("heading", { name: "Aperçu" }).click();
    await pause(1200);
    expect(drafts.has(PAY_ORDER)).toBe(false);
  });

  it("merges a draft with what its source holds, « Fusionner » reached with the keyboard before the pause ends", async () => {
    const draft = staleDraft();
    // The write the field sends as it is left lands on the way to the button, or waits for the
    // formatter: the button stays either way, and the merge waits for the write.
    for (const held of [false, true]) {
      draft.stored = PAY;
      draft.stale = true;
      draft.merged.length = 0;
      const { screen, source } = await documentation();
      await source.click();
      const release = held ? holdFormat() : undefined;
      await userEvent.keyboard("x{Shift>}{Tab}{Tab}{Tab}{/Shift}");
      expect(document.activeElement?.textContent, `held: ${held}`).toContain("Fusionner");
      await userEvent.keyboard("{Enter}");
      if (release) {
        await pause(400);
        release();
      }
      await expect.poll(code, SOON).toContain("version: 2");
      await pause(1500);
      expect(code(), `held: ${held}`).toContain('description: "x",');
      expect(draft.stored, `held: ${held}`).toContain("version: 2");
      expect(draft.stored, `held: ${held}`).toContain('description: "x",');
      expect(draft.merged, `held: ${held}`).toHaveLength(1);
      expect(draft.merged[0], `held: ${held}`).toContain('description: "x",');
      await expect.element(source).toHaveValue("x");
      expect(screen.getByText(/Le code change encore/).query()).toBeNull();
      await screen.unmount();
    }
  });

  it("merges a draft with what its source queued behind a write on its way to « Fusionner »", async () => {
    const draft = staleDraft();
    const release = holdFormat();
    const { screen, source } = await documentation();
    await source.click();
    await userEvent.keyboard("a");
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    await userEvent.keyboard("b");
    await screen.getByRole("button", { name: "Fusionner" }).click();
    await pause(400);
    release();
    await expect.poll(code, SOON).toContain("version: 2");
    await pause(1500);
    expect(code()).toContain("version: 2");
    expect(code()).toContain('description: "ab",');
    expect(draft.stored).toContain('description: "ab",');
    expect(draft.merged).toHaveLength(1);
    expect(draft.merged[0]).toContain('description: "ab",');
    await expect.element(source).toHaveValue("ab");
  });

  /**
   * « a » on its way to the formatter; then "" given, queued behind it, and « a » given again,
   * which empties the queue: "" is never written. Then « a » lands.
   */
  const dropQueued = async () => {
    const release = holdFormat();
    const { screen, source } = await documentation();
    const aside = screen.getByRole("heading", { name: "Aperçu" });
    await source.click();
    await userEvent.keyboard("a");
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    await userEvent.keyboard("{Backspace}");
    await aside.click();
    await source.click();
    await userEvent.keyboard("a");
    await aside.click();
    release();
    await expect.poll(code, SOON).toContain('description: "a",');
    return { screen, source, aside };
  };

  it("takes back the documentation of a draft given up, a text it queued and never wrote", async () => {
    const { drafts } = keepDrafts();
    const { screen, source, aside } = await dropQueued();
    await expect.poll(() => drafts.get(PAY_ORDER), SOON).toContain('description: "a",');
    await giveUpDraft(screen);
    await expect.poll(code, SOON).not.toContain("description");
    await expect.element(source).toHaveValue("");
    // Left again: the text given up is not written back.
    await source.click();
    await aside.click();
    await pause(1200);
    expect(served.formatRequests).toBe(1);
  });

  it("takes back the documentation Ctrl Z takes back in the code, a text it queued and never wrote", async () => {
    // The code back as read: its draft is given up.
    keepDrafts();
    const { screen, source, aside } = await dropQueued();
    await screen.getByRole("tab", { name: "Étapes" }).click();
    await screen.getByRole("button", { name: "Code", exact: true }).click();
    await userEvent.click(document.querySelector(".cm-content")!);
    await userEvent.keyboard("{Control>}z{/Control}");
    await expect.poll(code, SOON).not.toContain("description");
    await screen.getByRole("tab", { name: "Documentation" }).click();
    await expect.element(source).toHaveValue("");
    await source.click();
    await aside.click();
    await pause(1200);
    expect(served.formatRequests).toBe(1);
  });

  it("writes what is typed in it when the pane goes before the pause ends", async () => {
    const { screen } = await documentation();
    await screen.getByRole("textbox", { name: "Source" }).click();
    await userEvent.keyboard("Perdu");
    await screen.router.navigate({
      to: "/projects/$project/editor",
      params: { project: "boutique" },
      search: { path: REFUND_ORDER },
    });
    await expect
      .element(screen.getByRole("button", { name: /^refund Étape de code/ }), SOON)
      .toBeVisible();
    await expect.poll(() => saves.at(-1), SOON).toContain('description: "Perdu",');
    await expect
      .element(
        screen.getByText("Modification enregistrée dans le brouillon de pay-order.workflow.ts."),
      )
      .toBeInTheDocument();
  });

  it("asks before the browser tab closes while what is typed waits to be written", async () => {
    const { source } = await documentation();
    await source.click();
    await userEvent.keyboard("x");
    const leaving = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    // Before the pause ends: nothing is on its way yet.
    await expect.poll(leaving, { timeout: 300 }).toBe(true);
    await expect.poll(() => saves.at(-1), SOON).toContain('description: "x",');
    await expect.poll(leaving, SOON).toBe(false);
  });
});
