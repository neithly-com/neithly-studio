// An edit on its way, a protected branch, and how edits move the offsets of the next.
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import * as elementIndex from "@repo/element-index";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import {
  carry,
  moveEdit,
  throughChanges,
  throughFormat,
  throughText,
} from "#src/components/organigram/use-visual-edits";
import { project } from "#src/test-fixtures";
import {
  asCode,
  COUNT_CODE,
  COUNT_ORDER,
  REFUND_ORDER,
  SHIP_ORDER,
  SOON,
  TEXT,
  UNTIDY,
  code,
  holdFormat,
  open,
  saves,
  served,
  worker,
} from "#src/visual-edit/fixtures";

// The writer as it is, each of its functions a spy: a test makes it throw once.
vi.mock("@repo/element-index", { spy: true });

describe("an edit on its way when the pane goes", () => {
  it("is saved in the draft of its file, and said", async () => {
    const release = holdFormat();
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    await screen.getByRole("textbox", { name: "Durée" }).fill("2h");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => served.formatRequests, SOON).toBe(1);

    await screen.router.navigate({
      to: "/projects/$project/editor",
      params: { project: "boutique" },
      search: { path: REFUND_ORDER },
    });
    await expect
      .element(screen.getByRole("button", { name: /^refund Étape de code/ }), SOON)
      .toBeVisible();
    release();

    await expect
      .poll(() => saves.at(-1), SOON)
      .toContain('await sleep("2h", { key: "cool_down" });');
    await expect
      .element(
        screen.getByText("Modification enregistrée dans le brouillon de ship-order.workflow.ts."),
      )
      .toBeInTheDocument();
  });

  it("says so when it could not be written", async () => {
    const release = holdFormat();
    const screen = await open();
    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    await screen.getByRole("textbox", { name: "Durée" }).fill("2h");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => served.formatRequests, SOON).toBe(1);
    // Typed in the code meanwhile: the edit no longer fits it.
    await screen.getByRole("button", { name: "Code", exact: true }).click();
    await userEvent.click(document.querySelector(".cm-content")!);
    await userEvent.keyboard("x");

    await screen.router.navigate({
      to: "/projects/$project/editor",
      params: { project: "boutique" },
      search: { path: REFUND_ORDER },
    });
    await expect.poll(code, SOON).toContain('slug: "refund-order"');
    release();

    await expect
      .element(
        screen.getByText(
          "Une modification de ship-order.workflow.ts n'a pas pu s'écrire : Le code a changé pendant la modification : réessayez.",
        ),
        SOON,
      )
      .toBeInTheDocument();
  });
});

describe("a protected branch", () => {
  it("shows the settings read only, with neither adding nor removing", async () => {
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
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    await expect.element(drawer.getByText(/^Lecture seule : branche protégée/)).toBeVisible();
    await expect.element(drawer.getByRole("combobox", { name: "Nouvel essai" })).toBeDisabled();
    // A choice is said disabled, to the keyboard too.
    await expect
      .element(drawer.getByRole("button", { name: "Continuer avec une valeur" }))
      .toHaveAttribute("aria-disabled", "true");
    expect(drawer.getByRole("button", { name: "Supprimer" }).query()).toBeNull();
    expect(drawer.getByRole("button", { name: "Ajouter après" }).query()).toBeNull();
    // No « + » in the pile, between its rows or in an empty branch.
    expect(
      screen.getByRole("button", { name: "Ajouter un nœud", includeHidden: true }).query(),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Ajouter dans Sinon" }).query()).toBeNull();
    // Nor a name to change from its row.
    (screen.getByRole("button", { name: /^label Appel HTTP/ }).element() as HTMLElement).focus();
    await userEvent.keyboard("{F2}");
    expect(screen.getByRole("textbox", { name: "Nouveau nom de label" }).query()).toBeNull();
    // Its values are read only: still read in full, reached with the keyboard.
    await expect.element(drawer.getByRole("combobox", { name: "Méthode" })).toBeDisabled();
    const address = drawer
      .getByRole("group", { name: "Adresse", exact: true })
      .getByRole("textbox");
    await expect.element(address).toHaveAttribute("readonly");
    await expect.element(address).not.toBeDisabled();
    expect(drawer.getByRole("button", { name: "Ajouter un champ" }).query()).toBeNull();
    // Échap there closes the drawer: there is nothing to put back.
    address.element().focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();

    // The condition of an if is there whole, as the code writes it, and once.
    await screen.getByRole("button", { name: /^input\.order_id est vide Si/ }).click();
    const test = screen.getByRole("complementary", { name: /· Si$/ });
    await expect.element(test.getByText('input.order_id === ""', { exact: true })).toBeVisible();
    expect(test.getByRole("group", { name: "Condition", exact: true }).query()).toBeNull();
    expect(test.getByRole("textbox").query()).toBeNull();
    // Nothing to set there: no section that would only say it is read only.
    expect(test.getByRole("region", { name: "Réglages" }).query()).toBeNull();
  });

  it("shows the code of a block read only, read in full and reached with the keyboard", async () => {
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
    const screen = await open(COUNT_ORDER);
    await screen.getByRole("button", { name: /^Code let total = 0;/ }).click();
    const drawer = screen.getByRole("complementary", { name: "Code · Code" });
    await expect.element(drawer.getByText(/^Lecture seule : branche protégée/)).toBeVisible();
    const field = drawer.getByRole("textbox", { name: "Code" });
    await expect.element(field).toHaveValue(COUNT_CODE);
    await expect.element(field).toHaveAttribute("readonly");
    await expect.element(field).not.toBeDisabled();
    // No word on how to write what cannot be written.
    expect(drawer.getByText(/Ctrl Entrée/).query()).toBeNull();
    (field.element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
  });

  it("keeps − and + of the attempts and the unit of a duration disabled", async () => {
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
    served.shipOrder = asCode(TEXT);
    const screen = await open();
    await screen.getByRole("button", { name: /^label Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Étape de code" });
    await expect.element(drawer.getByText(/^Lecture seule : branche protégée/)).toBeVisible();
    await expect.element(drawer.getByRole("button", { name: "Un essai de plus" })).toBeDisabled();
    await expect.element(drawer.getByRole("button", { name: "Un essai de moins" })).toBeDisabled();
    await expect
      .element(drawer.getByRole("combobox", { name: "Délai entre les essais : unité" }))
      .toBeDisabled();

    await screen.getByRole("button", { name: /^cool_down Dormir/ }).click();
    const sleep = screen.getByRole("complementary", { name: "cool_down · Dormir" });
    await expect.element(sleep.getByRole("textbox", { name: "Durée" })).toBeDisabled();
    await expect.element(sleep.getByRole("combobox", { name: "Durée : unité" })).toBeDisabled();
  });
});

describe("a value given again as the code says it", () => {
  it("writes nothing when a fixed value is given again as the same expression", async () => {
    const screen = await open();
    await screen.getByRole("button", { name: /^label Appel HTTP/ }).click();
    const drawer = screen.getByRole("complementary", { name: "label · Appel HTTP" });
    const address = drawer.getByRole("group", { name: "Adresse", exact: true });
    await address.getByRole("button", { name: "Expression" }).click();
    const field = address.getByRole("textbox");
    await expect.element(field).toHaveValue('"https://carrier.example/labels"');
    await field.click();
    await userEvent.keyboard("{Enter}");
    // Given the time a write would take to be asked.
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(served.formatRequests).toBe(0);
  });
});

describe("how an edit made meanwhile moves the offsets of the next", () => {
  const BASE = "0123456789";

  it("moves what follows a change, keeps what precedes it, and loses what it replaced", () => {
    const map = throughChanges([{ from: 2, to: 4, insert: "abcd" }]);
    expect(map(1)).toBe(1);
    expect(map(4)).toBe(6);
    expect(map(8)).toBe(10);
    expect(map(2)).toBeUndefined();
    expect(map(3)).toBeUndefined();
    // Something inserted where a part starts goes before it.
    expect(throughChanges([{ from: 5, to: 5, insert: "xy" }])(5)).toBe(7);
  });

  it("reads the formatter's change from its two texts", () => {
    const map = throughText(BASE, "01xx23456789");
    expect(map(1)).toBe(1);
    expect(map(2)).toBe(4);
    expect(throughText("0123", "0ab3")(2)).toBeUndefined();
  });

  it("finds a part again in the formatted text when the formatter changed above and below it", () => {
    const before = `${UNTIDY}\n`;
    const startsIn = (text: string) => {
      const workflow = elementIndex
        .readFile(SHIP_ORDER, text)
        .elements.find((element) => element.kind === "workflow");
      const starts: number[] = [];
      const visit = (nodes: elementIndex.OutlineNode[]) => {
        for (const node of nodes) {
          starts.push(node.at.from);
          if (node.kind === "group" || node.kind === "for") visit(node.body);
          if (node.kind === "try") visit([...node.try, ...node.catch, ...node.finally]);
          if (node.kind === "if") visit([...node.checks, ...node.whenTrue, ...node.whenFalse]);
          if (node.kind === "step") visit(node.undo);
        }
      };
      visit(workflow?.kind === "workflow" ? workflow.outline : []);
      return starts;
    };
    const parts = startsIn(before);
    expect(parts.length).toBeGreaterThan(5);
    // The two texts share neither the line of the import nor the end: nothing between is kept.
    expect(parts.map(throughText(before, TEXT)).every((at) => at === undefined)).toBe(true);
    const map = throughFormat(SHIP_ORDER, before, TEXT);
    expect(parts.map(map)).toEqual(startsIn(TEXT));
    // What is not where a part starts is still lost.
    expect(map(before.indexOf("carrier.example"))).toBeUndefined();
  });

  it("carries an edit over those that landed since it was read, and not over typing", () => {
    const landed = [
      { base: BASE, next: `ab${BASE}`, map: throughText(BASE, `ab${BASE}`) },
      { base: `ab${BASE}`, next: `ab${BASE}c`, map: throughText(`ab${BASE}`, `ab${BASE}c`) },
    ];
    expect(carry(landed, BASE, `ab${BASE}c`)?.(3)).toBe(5);
    expect(carry(landed, BASE, BASE)?.(3)).toBe(3);
    // The text changed otherwise: by typing.
    expect(carry(landed, BASE, `ab${BASE}cd`)).toBeUndefined();
    expect(carry(landed, "typed", `ab${BASE}c`)).toBeUndefined();
  });

  it("moves each offset an edit names, and gives up when its part went", () => {
    const map = (offset: number) => (offset === 0 ? undefined : offset + 10);
    expect(moveEdit({ kind: "remove", at: 4, undo: true }, map)).toEqual({
      kind: "remove",
      at: 14,
      undo: true,
    });
    const part = { kind: "try" } as const;
    expect(moveEdit({ kind: "insert", place: { after: 2 }, part }, map)).toEqual({
      kind: "insert",
      place: { after: 12 },
      part,
    });
    expect(moveEdit({ kind: "insert", place: { first: 3, branch: "catch" }, part }, map)).toEqual({
      kind: "insert",
      place: { first: 13, branch: "catch" },
      part,
    });
    expect(moveEdit({ kind: "insert", place: { last: "run" }, part }, map)).toEqual({
      kind: "insert",
      place: { last: "run" },
      part,
    });
    expect(moveEdit({ kind: "remove", at: 0 }, map)).toBeUndefined();
  });

  it("moves the parts a move or a new block names, and the place they go", () => {
    const map = (offset: number) => (offset === 0 ? undefined : offset + 10);
    const move = { kind: "move", at: 4, last: 6 } as const;
    const moved = { kind: "move", at: 14, last: 16 };
    expect(moveEdit({ ...move, place: { after: 2 } }, map)).toEqual({
      ...moved,
      place: { after: 12 },
    });
    expect(moveEdit({ ...move, place: { first: 3, branch: "catch" } }, map)).toEqual({
      ...moved,
      place: { first: 13, branch: "catch" },
    });
    expect(moveEdit({ kind: "move", at: 4, place: { last: "run" } }, map)).toEqual({
      kind: "move",
      at: 14,
      place: { last: "run" },
    });
    const wrap = { kind: "wrap", in: "group", key: "group" } as const;
    expect(moveEdit({ ...wrap, at: 4, last: 6 }, map)).toEqual({ ...wrap, at: 14, last: 16 });
    expect(moveEdit({ kind: "unwrap", at: 4 }, map)).toEqual({ kind: "unwrap", at: 14 });
    // The first part, the last or the place went.
    expect(moveEdit({ ...move, at: 0, place: { after: 2 } }, map)).toBeUndefined();
    expect(moveEdit({ ...move, last: 0, place: { after: 2 } }, map)).toBeUndefined();
    expect(moveEdit({ ...move, place: { after: 0 } }, map)).toBeUndefined();
    expect(moveEdit({ ...wrap, at: 4, last: 0 }, map)).toBeUndefined();
  });

  it("leaves a column constrained as it is, named by its table and its name (J23)", () => {
    const map = (offset: number) => offset + 10;
    const constraints = {
      kind: "column-constraints",
      table: 0,
      column: "heures",
      constraints: { min: { value: 0 } },
      from: {},
    } as const;
    expect(moveEdit(constraints, map)).toEqual(constraints);
    const unique = { kind: "column-unique", table: 1, column: "code", unique: true } as const;
    expect(moveEdit(unique, map)).toEqual(unique);
    const hidden = { kind: "column-private", table: 1, column: "code", private: true } as const;
    expect(moveEdit(hidden, map)).toEqual(hidden);
    // So is what it takes by default (K9).
    const fallback = { kind: "column-default", table: 1, column: "code", default: "A" } as const;
    expect(moveEdit(fallback, map)).toEqual(fallback);
  });

  it("moves a rule added to a field with it, and leaves one on all the fields as it is (G3)", () => {
    const map = (offset: number) => (offset === 0 ? undefined : offset + 10);
    const rule = { kind: "rule-add", check: "isSmall", message: "" } as const;
    expect(moveEdit({ ...rule, on: { at: 4, code: "z.int()" } }, map)).toEqual({
      ...rule,
      on: { at: 14, code: "z.int()" },
    });
    expect(moveEdit({ ...rule, on: { event: 0 } }, map)).toEqual({ ...rule, on: { event: 0 } });
    expect(moveEdit({ ...rule, on: { at: 0, code: "z.int()" } }, map)).toBeUndefined();
    // A rule changed or taken off is named by its place, as a field is.
    expect(moveEdit({ kind: "rule-remove", at: 4, code: ".refine(isSmall)" }, map)).toEqual({
      kind: "rule-remove",
      at: 14,
      code: ".refine(isSmall)",
    });
  });
});
