// Parts that exist, moved (#1106): put in a new block, taken out of it, their block taken off, by
// the menu of a right click; dragged in the stack and the flowchart; and taken back with Ctrl Z.
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { setPreferences } from "#src/lib/preferences";
import { pressToDrag } from "#src/lib/ui/press-to-drag";
import { project } from "#src/test-fixtures";
import { renderApp } from "#src/testing";
import {
  code,
  holdFormat,
  pause,
  served,
  SHIP_ORDER,
  SOON,
  staleDraft,
  worker,
} from "#src/visual-edit/fixtures";

const file = (run: string) => `import { emit, Step, transaction, Workflow } from "@repo/workflow";
import { invoicesTable, stockTable } from "@repo/db";
import { Inject } from "@nestjs/common";
import { type Db } from "@repo/db";
import { eq } from "drizzle-orm";
import { WORKFLOW_DB } from "#src/workflows/workflows.module";

@Workflow({ slug: "ship-order", name: "Validate an order", trigger: { type: "manual" } })
export class ShipOrderWorkflow {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: { order_id: string }) {
${run}
  }

  @Step({ transactional: true })
  async reserve(id: string) {
    await this.db.update(stockTable).set({ status: "reserved" }).where(eq(stockTable.order_id, id));
  }

  @Step({ transactional: true })
  async invoice(id: string) {
    await this.db.insert(invoicesTable).values({ order_id: id });
  }

  @Step()
  async notify(id: string) {
    return id;
  }
}
`;
const RESERVE = "await this.reserve(input.order_id);";
const INVOICE = "await this.invoice(input.order_id);";
const NOTIFY = "await this.notify(input.order_id);";
const FLAT = file(`    ${RESERVE}\n    ${INVOICE}\n    ${NOTIFY}`);
const BLOCK = file(
  `    await transaction("save", async () => {\n      ${RESERVE}\n    });\n    ${INVOICE}\n    ${NOTIFY}`,
);
const FULL = file(
  `    await transaction("save", async () => {\n      ${RESERVE}\n      ${INVOICE}\n    });\n    ${NOTIFY}`,
);
const USED = file(
  `    await transaction("save", async () => {\n      ${RESERVE}\n    });\n    const made = ${INVOICE}\n    await this.notify(made);`,
);

type View = "pile" | "organigram";
const opened = async (text: string, view: View = "pile") => {
  served.shipOrder = text;
  setPreferences({ editorView: view });
  const screen = await renderApp(`/projects/boutique/editor?path=${SHIP_ORDER}`, {
    keepPreferences: true,
  });
  await expect.element(screen.getByRole("button", { name: /^reserve Mettre/ }), SOON).toBeVisible();
  return screen;
};
type Screen = Awaited<ReturnType<typeof opened>>;
const part = (screen: Screen, name: string) =>
  // With its type: the explorer has buttons of the same names.
  screen.getByRole("button", { name: new RegExp(`^${name} (Mettre|Insérer|Étape|Transaction)`) });
const menuOf = async (screen: Screen, name: string) => {
  await part(screen, name).click({ button: "right" });
  await expect.element(page.getByRole("menu")).toBeVisible();
};
const items = () =>
  page
    .getByRole("menuitem")
    .elements()
    .map((item) => item.textContent);
const choose = async (name: string) => page.getByRole("menuitem", { name, exact: true }).click();
const wrapIn = async (block: string) => {
  await choose("Mettre dans un bloc");
  await choose(block);
};
/** The body of `run`, its lines trimmed: the fake formatter indents nothing. */
const run = () => {
  const text = code() ?? "";
  return text
    .slice(text.indexOf("async run"), text.indexOf("@Step"))
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && line !== "}")
    .slice(1);
};

const fire = (type: string, x: number, y: number, on: EventTarget = window) =>
  on.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      clientX: x,
      clientY: y,
      button: 0,
      pointerType: "mouse",
    }),
  );
const boxOf = (screen: Screen, name: string) =>
  part(screen, name).element().getBoundingClientRect();
/** Presses a part and moves the pointer to a point, not released. */
const hold = async (screen: Screen, name: string, x: number, y: number) => {
  const box = boxOf(screen, name);
  const at = { x: box.left + 40, y: box.top + box.height / 2 };
  fire("pointerdown", at.x, at.y, part(screen, name).element());
  fire("pointermove", at.x + 10, at.y);
  await pause(50);
  fire("pointermove", x, y);
  await pause(50);
};
const landing = () => document.querySelector<HTMLElement>("[data-landing]")?.dataset.landing;

beforeEach(() => {
  pressToDrag.delay = 0;
  return () => {
    pressToDrag.delay = 200;
  };
});

describe("the menu that moves parts", () => {
  it("puts one part in a new Transaction, and Ctrl Z takes it back", async () => {
    const screen = await opened(FLAT);
    await menuOf(screen, "invoice");
    expect(items()).toEqual([
      "Ouvrir",
      "Renommer",
      "Voir dans le code",
      "Mettre dans un bloc",
      "Supprimer",
    ]);
    await wrapIn("Transaction");
    await expect
      .poll(run, SOON)
      .toEqual([RESERVE, 'await transaction("save", async () => {', INVOICE, "});", NOTIFY]);
    await expect.element(part(screen, "save")).toBeVisible();

    // Its keys wait while a menu is up, closing included.
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await userEvent.keyboard("{Control>}z{/Control}");
    await expect.poll(run, SOON).toEqual([RESERVE, INVOICE, NOTIFY]);
    await expect.element(part(screen, "save")).not.toBeInTheDocument();
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await expect.element(part(screen, "save")).toBeVisible();
  });

  it.each(["pile", "organigram"] as const)(
    "puts the parts chosen with Shift in one block (%s)",
    async (view) => {
      const screen = await opened(FLAT, view);
      await part(screen, "reserve").click();
      await expect.element(screen.getByRole("complementary", { name: /^reserve/ })).toBeVisible();
      await part(screen, "invoice").click({ modifiers: ["Shift"] });
      // Several are chosen: no drawer, which holds one.
      await expect
        .element(screen.getByRole("complementary", { name: /^reserve/ }))
        .not.toBeInTheDocument();
      for (const name of ["reserve", "invoice"]) {
        await expect.element(part(screen, name)).toHaveAttribute("aria-pressed", "true");
      }
      await expect.element(part(screen, "notify")).toHaveAttribute("aria-pressed", "false");

      await menuOf(screen, "invoice");
      await expect.element(page.getByRole("menu", { name: "Actions sur 2 nœuds" })).toBeVisible();
      expect(items()).toEqual(["Mettre dans un bloc"]);
      await wrapIn("Groupe");
      await expect
        .poll(run, SOON)
        .toEqual(['await group("group", async () => {', RESERVE, INVOICE, "});", NOTIFY]);
    },
  );

  it("chooses afresh from another block, and gives the choice up on Escape", async () => {
    const screen = await opened(BLOCK);
    await part(screen, "reserve").click({ modifiers: ["Shift"] });
    await part(screen, "invoice").click({ modifiers: ["Shift"] });
    await expect.element(part(screen, "reserve")).toHaveAttribute("aria-pressed", "false");
    await expect.element(part(screen, "invoice")).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("{Escape}");
    await expect.element(part(screen, "invoice")).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps the parts chosen when Escape closes their menu", async () => {
    const screen = await opened(FLAT);
    await part(screen, "reserve").click({ modifiers: ["Shift"] });
    await part(screen, "invoice").click({ modifiers: ["Shift"] });
    await menuOf(screen, "invoice");
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await expect.element(part(screen, "reserve")).toHaveAttribute("aria-pressed", "true");
  });

  it("takes a part out of its block, just after it", async () => {
    const screen = await opened(FULL);
    await menuOf(screen, "reserve");
    await choose("Sortir de save");
    await expect
      .poll(run, SOON)
      .toEqual(['await transaction("save", async () => {', INVOICE, "});", RESERVE, NOTIFY]);
  });

  it("takes a block off, its parts staying in place", async () => {
    const screen = await opened(FULL);
    await menuOf(screen, "save");
    await choose("Retirer le bloc, garder les étapes");
    await expect.poll(run, SOON).toEqual([RESERVE, INVOICE, NOTIFY]);
  });

  it("says why it refuses, and changes nothing", async () => {
    const screen = await opened(USED);
    const before = run();
    await menuOf(screen, "invoice");
    await wrapIn("Transaction");
    await expect.element(page.getByText(/notify utilise le résultat de invoice/)).toBeVisible();
    expect(run()).toEqual(before);
  });
});

/** Neither Shift and a click, nor a drag, nor Ctrl Z does anything. */
const nothingMoves = async (screen: Screen) => {
  const before = run();
  await part(screen, "invoice").click({ modifiers: ["Shift"] });
  const first = boxOf(screen, "reserve");
  await hold(screen, "notify", first.left + 60, first.top);
  expect(document.querySelector("[data-dragging]")).toBeNull();
  fire("pointerup", 0, 0);
  await userEvent.keyboard("{Control>}z{/Control}");
  await pause(200);
  expect(run()).toEqual(before);
};

describe("a part dragged", () => {
  it.each(["pile", "organigram"] as const)("goes in a block, lit (%s)", async (view) => {
    const screen = await opened(BLOCK, view);
    const into = boxOf(screen, "reserve");
    await hold(screen, "invoice", into.left + 60, into.bottom + 2);
    expect(landing()).toBe("moves");
    expect(document.querySelectorAll("[data-lit]")).toHaveLength(1);
    fire("pointerup", 0, 0);
    await expect
      .poll(run, SOON)
      .toEqual(['await transaction("save", async () => {', RESERVE, INVOICE, "});", NOTIFY]);
    expect(landing()).toBeUndefined();
    // A drag is no click: no drawer opens.
    expect(screen.getByRole("complementary").query()).toBeNull();
  });

  it("goes higher up", async () => {
    const screen = await opened(FLAT, "organigram");
    const first = boxOf(screen, "reserve");
    await hold(screen, "notify", first.left + 60, first.top - 4);
    fire("pointerup", 0, 0);
    await expect.poll(run, SOON).toEqual([NOTIFY, RESERVE, INVOICE]);
  });

  it("goes out of a block, at the indent of what follows it", async () => {
    const screen = await opened(FULL);
    const last = boxOf(screen, "invoice");
    const block = boxOf(screen, "save");
    await hold(screen, "reserve", block.left - 20, last.bottom);
    fire("pointerup", 0, 0);
    await expect
      .poll(run, SOON)
      .toEqual(['await transaction("save", async () => {', INVOICE, "});", RESERVE, NOTIFY]);
  });

  it("moves with the parts chosen together", async () => {
    const screen = await opened(FLAT);
    await part(screen, "invoice").click({ modifiers: ["Shift"] });
    await part(screen, "notify").click({ modifiers: ["Shift"] });
    const first = boxOf(screen, "reserve");
    await hold(screen, "notify", first.left + 60, first.top);
    fire("pointerup", 0, 0);
    await expect.poll(run, SOON).toEqual([INVOICE, NOTIFY, RESERVE]);
  });

  it("says by the pointer why it cannot go there, and stays", async () => {
    const screen = await opened(USED, "organigram");
    const before = run();
    const into = boxOf(screen, "reserve");
    await hold(screen, "invoice", into.left + 60, into.bottom + 2);
    expect(landing()).toBe("refused");
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Impossible : notify utilise le résultat de invoice. Déplacez les deux ensemble.",
      );
    expect(document.querySelectorAll("[data-lit]")).toHaveLength(0);
    fire("pointerup", 0, 0);
    await pause(300);
    expect(run()).toEqual(before);
  });

  it("stays on Escape, where it was, and after a press too short", async () => {
    const screen = await opened(FLAT);
    const first = boxOf(screen, "reserve");
    await hold(screen, "notify", first.left + 60, first.top);
    expect(landing()).toBe("moves");
    await userEvent.keyboard("{Escape}");
    expect(landing()).toBeUndefined();
    fire("pointerup", 0, 0);

    const own = boxOf(screen, "notify");
    await hold(screen, "notify", own.left + 60, own.bottom);
    expect(landing()).toBeUndefined();
    fire("pointerup", 0, 0);

    pressToDrag.delay = 5000;
    await hold(screen, "notify", first.left + 60, first.top);
    expect(document.querySelector("[data-dragging]")).toBeNull();
    fire("pointerup", 0, 0);
    await pause(300);
    expect(run()).toEqual([RESERVE, INVOICE, NOTIFY]);
  });

  it("is given up when the file changes under it: another part would move", async () => {
    const screen = await opened(FULL);
    const release = holdFormat();
    await menuOf(screen, "save");
    await choose("Retirer le bloc, garder les étapes");
    const last = boxOf(screen, "notify");
    await hold(screen, "reserve", last.left + 60, last.bottom);
    expect(landing()).toBe("moves");
    // Its keys wait: Ctrl Z would change the file under it.
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(landing()).toBe("moves");
    release();
    await expect.poll(() => document.querySelector("[data-dragging]"), SOON).toBeNull();
    fire("pointerup", 0, 0);
    await pause(300);
    expect(run()).toEqual([RESERVE, INVOICE, NOTIFY]);
  });

  it("goes nowhere over the drawer, nor when another button is released", async () => {
    const screen = await opened(FLAT);
    await part(screen, "notify").click();
    const drawer = screen.getByRole("complementary", { name: /^notify/ });
    await expect.element(drawer).toBeVisible();
    await pause(300);
    const first = boxOf(screen, "reserve");
    await hold(screen, "notify", drawer.element().getBoundingClientRect().left + 20, first.top);
    expect(document.querySelector("[data-dragging]")).not.toBeNull();
    expect(landing()).toBeUndefined();
    fire("pointerup", 0, 0);

    await hold(screen, "notify", first.left + 60, first.top);
    expect(landing()).toBe("moves");
    window.dispatchEvent(new PointerEvent("pointerup", { button: 2 }));
    await pause(300);
    expect(document.querySelector("[data-dragging]")).toBeNull();
    expect(run()).toEqual([RESERVE, INVOICE, NOTIFY]);
  });
});

describe("a For each in the flowchart", () => {
  it("has the menu of the others", async () => {
    const loop = `for (const item of ["a", "b"]) {\n      await this.reserve(item);\n    }`;
    const screen = await opened(file(`    ${loop}\n    ${NOTIFY}`), "organigram");
    await screen
      .getByText(/^Pour chaque/)
      .first()
      .click({ button: "right" });
    await expect.element(page.getByRole("menu", { name: /Pour chaque/ })).toBeVisible();
    await wrapIn("Groupe");
    await expect
      .poll(run, SOON)
      .toEqual([
        'await group("group", async () => {',
        'for (const item of ["a", "b"]) {',
        "await this.reserve(item);",
        "});",
        NOTIFY,
      ]);
  });
});

describe("the keys that take back", () => {
  it("make it again with Ctrl Y, and leave a field its own typing", async () => {
    const screen = await opened(FULL);
    await menuOf(screen, "save");
    await choose("Retirer le bloc, garder les étapes");
    await expect.poll(run, SOON).toEqual([RESERVE, INVOICE, NOTIFY]);
    // Its keys wait while a menu is up, closing included.
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await userEvent.keyboard("{Control>}z{/Control}");
    // The file first: the pile may still be the one drawn before the change.
    await expect
      .poll(run, SOON)
      .toEqual(['await transaction("save", async () => {', RESERVE, INVOICE, "});", NOTIFY]);
    await expect.element(part(screen, "save")).toBeVisible();
    // Behind a question, they wait for its answer.
    const question = document.createElement("div");
    question.setAttribute("role", "alertdialog");
    document.body.append(question);
    await userEvent.keyboard("{Control>}y{/Control}");
    await pause(300);
    question.remove();
    await expect.element(part(screen, "save")).toBeVisible();
    await userEvent.keyboard("{Control>}y{/Control}");
    await expect.poll(run, SOON).toEqual([RESERVE, INVOICE, NOTIFY]);

    await part(screen, "notify").click();
    await screen
      .getByRole("complementary", { name: /^notify/ })
      .getByRole("textbox", { name: "Identifiant" })
      .click();
    await userEvent.keyboard("{Control>}z{/Control}");
    await pause(300);
    expect(run()).toEqual([RESERVE, INVOICE, NOTIFY]);
  });
});

describe("where nothing is written", () => {
  it("moves nothing on a protected branch", async () => {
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
    const screen = await opened(FLAT);
    await nothingMoves(screen);
    await menuOf(screen, "reserve");
    expect(items()).toEqual(["Ouvrir", "Voir dans le code"]);
  });

  it("waits for the end of a merge", async () => {
    const draft = staleDraft(4000, { path: SHIP_ORDER, text: FLAT });
    const screen = await opened(FLAT);
    await screen.getByRole("button", { name: "Fusionner" }).click();
    await nothingMoves(screen);
    await menuOf(screen, "reserve");
    await expect
      .element(page.getByRole("menuitem", { name: "Mettre dans un bloc" }))
      .toHaveAttribute("aria-disabled", "true");
    expect(draft.merged).toHaveLength(0);
  });
});
