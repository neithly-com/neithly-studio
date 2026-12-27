// The parts of a route are moved, chosen and taken back as those of a workflow are: they are the
// same chart (#1626). The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { beforeEach, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { setPreferences } from "#src/lib/preferences";
import { pressToDrag } from "#src/lib/ui/press-to-drag";
import { renderApp } from "#src/testing";
import { code, pause, served, SOON } from "#src/visual-edit/fixtures";

const CTRL = "apps/api/src/clients/clients.controller.ts";
const FIRST = "const first = await this.db.select().from(clientsTable);";
const SECOND = "const second = await this.db.select().from(clientsTable);";
const file = (answer: string) => `import { Controller, Get, Inject } from "@nestjs/common";
import { type Db, clientsTable } from "@repo/db";
import { DB } from "#src/database";

@Controller("clients")
export class ClientsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list() {
    ${FIRST}
    ${SECOND}
    ${answer}
  }
}
`;
const part = (name: string) => page.getByRole("button", { name: new RegExp(`^${name} `) });
const choose = (name: string) => page.getByRole("menuitem", { name, exact: true }).click();
const lines = () =>
  (code() ?? "")
    .slice((code() ?? "").indexOf("async list()"))
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && line !== "}");

beforeEach(() => {
  pressToDrag.delay = 0;
  return () => {
    pressToDrag.delay = 200;
  };
});

const opened = async (text: string) => {
  await page.viewport(1500, 1100);
  served.shipOrder = text;
  setPreferences({ editorView: "organigram" });
  await renderApp(`/projects/boutique/editor?path=${CTRL}`, { keepPreferences: true });
  await pause(3000);
};

it("opens the drawer of the workflows on a block of a route, and chooses two with Shift", async () => {
  await opened(file("return [];"));
  await part("first").click();
  await expect.element(page.getByRole("complementary", { name: /^first/ })).toBeVisible();
  // What a route has in the drawer: its table; and what every part has: its place in the code.
  await expect.element(page.getByRole("button", { name: "Voir dans le code" })).toBeVisible();
  await part("second").click({ modifiers: ["Shift"] });
  await expect.element(page.getByRole("complementary", { name: /^first/ })).not.toBeInTheDocument();
  for (const name of ["first", "second"]) {
    await expect.element(part(name)).toHaveAttribute("aria-pressed", "true");
  }
});

it("puts the blocks of a route in a new block from the menu of a right click, and Ctrl Z takes it back", async () => {
  await opened(file("return [];"));
  await part("first").click({ button: "right" });
  await expect.element(page.getByRole("menu")).toBeVisible();
  await choose("Mettre dans un bloc");
  await choose("Essayer");
  await expect.poll(() => lines().some((line) => line.startsWith("try {")), SOON).toBe(true);
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  await userEvent.keyboard("{Control>}z{/Control}");
  await expect.poll(() => lines().some((line) => line.startsWith("try {")), SOON).toBe(false);
});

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

it("drags a block of a route above another, where the code moves it", async () => {
  await opened(file("return [];"));
  expect(lines().slice(1, 3)).toEqual([FIRST, SECOND]);
  const target = part("first").element().getBoundingClientRect();
  const box = part("second").element().getBoundingClientRect();
  const at = { x: box.left + 40, y: box.top + box.height / 2 };
  fire("pointerdown", at.x, at.y, part("second").element());
  fire("pointermove", at.x + 10, at.y);
  await pause(50);
  fire("pointermove", target.left + 60, target.top);
  await pause(50);
  expect(document.querySelector<HTMLElement>("[data-landing]")?.dataset.landing).toBe("moves");
  fire("pointerup", 0, 0);
  await expect.poll(() => lines().slice(1, 3), SOON).toEqual([SECOND, FIRST]);
});
