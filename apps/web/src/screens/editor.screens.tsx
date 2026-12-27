// The screens of the editor in images (docs/dev/screens.md): each file kind that FilePane draws, and
// the drawers of a step, which PartValues fills, in both themes. Run on demand with `pnpm screens`,
// never by `pnpm test`: it compares each image with the one a run on another commit took.
import "#src/styles.css";
import { describe, expect, it } from "vitest";
import { type Locator, page } from "vitest/browser";

import { setPreferences } from "#src/lib/preferences";
import { mockScreensApi } from "#src/screens/api";
import * as source from "#src/screens/sources";
import { renderApp } from "#src/testing";

mockScreensApi();

type Screen = Awaited<ReturnType<typeof renderApp>>;

interface Picture {
  name: string;
  path: string;
  /** The view of a workflow: the flowchart by default, or its code. */
  view?: "organigram" | "code";
  /** What to do once the file is open, before the picture. */
  open?: (screen: Screen) => Promise<void>;
}

const click =
  (name: string | RegExp, role: "button" | "tab" = "button") =>
  async (screen: Screen) => {
    await screen.getByRole(role, { name }).first().click();
  };

/** One entry per picture: add the screen of a new kind of file or drawer here. */
const PICTURES: Picture[] = [
  { name: "workflow-flowchart", path: source.RESERVE },
  { name: "workflow-code", path: source.RESERVE, view: "code" },
  { name: "workflow-switch", path: source.SORT },
  { name: "workflow-loop", path: source.REMIND },
  { name: "workflow-condition", path: source.SETTLE },
  { name: "drawer-read-row", path: source.RESERVE, open: click(/^order /) },
  { name: "drawer-code-step", path: source.RESERVE, open: click(/^reserve /) },
  { name: "drawer-http-call", path: source.RESERVE, open: click(/^notify /) },
  { name: "drawer-condition", path: source.SETTLE, open: click(/input\.score/) },
  { name: "drawer-return", path: source.SETTLE, open: click(/^Rendre/) },
  { name: "drawer-loop", path: source.SETTLE, open: click(/Pour chaque/) },
  { name: "workflow-settings", path: source.RESERVE, open: click(/Réglages/, "tab") },
  { name: "workflow-settings-http", path: source.CONFIRM, open: click(/Réglages/, "tab") },
  { name: "workflow-documentation", path: source.RESERVE, open: click(/Documentation/, "tab") },
  { name: "table", path: source.ORDERS_TABLE },
  { name: "table-with-reference", path: source.ITEMS_TABLE },
  { name: "event", path: source.DELIVERED },
  { name: "function", path: source.SEND_INVOICE },
  { name: "controller", path: source.CONTROLLER },
  { name: "json", path: source.PACKAGE },
];

for (const theme of ["dark", "light"] as const) {
  describe(`the editor, ${theme}`, () => {
    for (const { name, path, view = "organigram", open } of PICTURES) {
      it(`draws ${name}`, async () => {
        setPreferences({ editorView: view, theme });
        const screen = await renderApp(`/projects/boutique/editor?path=${path}`, {
          keepPreferences: true,
        });
        const file = path.split("/").at(-1) ?? path;
        await expect.element(screen.getByRole("heading", { level: 1, name: file })).toBeVisible();
        if (open) await open(screen);
        // Everything drawn, the code coloured: the editor and the chart take a moment.
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const body: Locator = page.elementLocator(document.body);
        await expect(body).toMatchScreenshot(`${theme}/${name}`);
      });
    }
  });
}
