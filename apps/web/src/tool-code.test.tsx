import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { ToolCode } from "#src/api/generated/api.schemas";
import { localRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

// « Code de l'outil », in the tab « Mise à jour » of the settings of a project (ADR 0030, K2).

const worker = mockApi();

const PAGE = `/projects/${project.slug}/settings?tab=update`;
const [HEAD, BASE, UPDATE] = ["a", "b", "c"].map((letter) => letter.repeat(40)) as [
  string,
  string,
  string,
];
const ENGINE = "packages/workflow/src/engine.ts";
const ADMIN = "apps/api/src/admin/admin.controller.ts";

const outdated = (more: Partial<ToolCode> = {}): ToolCode => ({
  state: "outdated",
  branch: "dev",
  head: HEAD,
  since: "2026-11-01T10:00:00.000Z",
  merge: { base: BASE, update: UPDATE },
  files: {
    total: 2,
    items: [
      { path: "package.json", status: "modified" },
      { path: "packages/workflow/src/wake.ts", status: "added" },
    ],
  },
  conflicts: [],
  ...more,
});

/** Serves the repository with `main` and `dev`, the branch of Dev, and what each has of the tool. */
function serve(of: (branch: string) => ToolCode, answer?: () => Response) {
  const asked: string[] = [];
  const sent: unknown[] = [];
  worker.use(
    getListProjectsMockHandler({
      projects: [
        {
          ...project,
          environments: [{ ...project.environments[0]!, branch: "dev", deployedByTool: true }],
        },
      ],
    }),
    http.get("*/projects/:projectId/repository", () =>
      HttpResponse.json({
        ...localRepository,
        workspace: {
          defaultBranch: "main",
          branches: ["dev", "main"].map((name) => ({ name, head: HEAD })),
        },
      }),
    ),
    http.get("*/projects/:projectId/repository/tool-code", ({ request }) => {
      const branch = new URL(request.url).searchParams.get("branch")!;
      asked.push(branch);
      return HttpResponse.json(of(branch));
    }),
    http.get("*/projects/:projectId/repository/tool-code/conflict", ({ request }) => {
      const query = Object.fromEntries(new URL(request.url).searchParams);
      expect(query).toMatchObject({ branch: "dev", base: BASE, update: UPDATE });
      return HttpResponse.json({
        path: query.path,
        base: "export const tries = 1;\n",
        source: "export const tries = 2;\n",
        target: "export const tries = 3;\n",
        merged:
          "<<<<<<< dev\nexport const tries = 2;\n=======\nexport const tries = 3;\n>>>>>>> outil\n",
      });
    }),
    http.post("*/projects/:projectId/repository/tool-code", async ({ request }) => {
      sent.push(await request.json());
      return (
        answer?.() ??
        HttpResponse.json({ branch: "mise-a-jour-outil", commit: UPDATE }, { status: 201 })
      );
    }),
  );
  return { asked, sent };
}

/** The tab « Mise à jour » of the settings, where the update is read as it opens. */
async function openTab() {
  const screen = await renderApp(PAGE);
  const tab = screen.getByRole("region", { name: "Code de l'outil" });
  return {
    screen,
    tab,
    save: tab.getByRole("button", { name: "Faire la branche" }),
  };
}

const conflict = (path: string, revision = "1") => ({
  path,
  base: "text" as const,
  source: "text" as const,
  target: "text" as const,
  settles: true,
  revision,
});

describe("the code of the tool in a project, brought up to date (K2)", () => {
  it("compares the branch Dev runs, shows what changes, and says the branch it makes", async () => {
    const { asked, sent } = serve(() => outdated());
    const { screen, tab, save } = await openTab();
    await expect
      .element(tab.getByRole("button", { name: "Branche à mettre à jour" }))
      .toHaveTextContent("dev");
    await tab.getByText("2 fichiers changent sans conflit").click();
    await expect
      .element(tab.getByRole("listitem").first())
      .toHaveTextContent("package.jsonmodifié");
    expect(tab.getByText(/pnpm install/).query()).toBeNull();
    await save.click();
    await expect.element(tab.getByText(/La branche mise-a-jour-outil est prête/)).toBeVisible();
    await expect
      .element(tab.getByRole("link", { name: "Ouvrir mise-a-jour-outil dans l'éditeur" }))
      .toBeVisible();
    expect(screen).toBeDefined();
    expect(sent).toEqual([
      {
        branch: "dev",
        head: HEAD,
        base: BASE,
        update: UPDATE,
        files: [],
      },
    ]);
    // Compared once: the whole project is written again for it.
    expect(asked).toEqual(["dev"]);
  });

  it("says what the update touches, since when, and what taking it or not means, before the branch is made", async () => {
    serve(() =>
      outdated({
        files: {
          total: 3,
          items: [
            { path: "package.json", status: "modified" },
            { path: "packages/workflow/src/wake.ts", status: "added" },
            { path: "packages/db/migrations/0004_engine.sql", status: "added" },
          ],
        },
        conflicts: [conflict(ADMIN)],
      }),
    );
    const { tab } = await openTab();
    const stakes = tab.getByRole("region", { name: "Ce que cette mise à jour touche" });

    await expect.element(stakes).toMatchTextContent(/dernière fois dans dev/);
    await expect.element(stakes).toMatchTextContent(/Le moteur des workflows : 1 fichier/);
    await expect.element(stakes).toMatchTextContent(/L'API d'administration : 1 fichier/);
    await expect.element(stakes).toMatchTextContent(/Migrations de la base : 1 fichier/);
    await expect.element(stakes).toMatchTextContent(/Configuration \(pnpm.*: 1 fichier/);
    await expect
      .element(stakes)
      .toMatchTextContent(/Si vous ne la prenez pas : il garde son moteur/);
    await expect
      .element(stakes.getByRole("note"))
      .toMatchTextContent(/1 fichier a été changé par vous et par l'outil, et une migration/);
  });

  it("puts the risk first, folds each kind of impact, and counts the conflicts settled", async () => {
    serve(() =>
      outdated({
        files: { total: 1, items: [{ path: "packages/workflow/src/wake.ts", status: "added" }] },
        conflicts: [conflict(ENGINE), conflict(ADMIN)],
      }),
    );
    const { tab } = await openTab();
    const stakes = tab.getByRole("region", { name: "Ce que cette mise à jour touche" });

    await expect.element(stakes.getByRole("note")).toMatchTextContent(/Risque plus élevé/);
    // A card is closed until it is opened: its files are not read before.
    const card = stakes.getByText(/Le moteur des workflows/).first();
    expect(card.element().closest("details")?.open).toBe(false);
    await card.click();
    expect(card.element().closest("details")?.open).toBe(true);

    const progress = tab.getByRole("status").filter({ hasText: "Réglés" });
    await expect.element(progress).toHaveTextContent("Réglés : 0 sur 2");
    await tab.getByRole("button", { name: "Garder la version de l'outil" }).click();
    await expect.element(progress).toHaveTextContent("Réglés : 1 sur 2");
  });

  it("puts the kinds of impact one under the other, each the whole width", async () => {
    serve(() =>
      outdated({
        files: {
          total: 3,
          items: [
            { path: "packages/workflow/src/wake.ts", status: "added" },
            { path: "package.json", status: "modified" },
          ],
        },
        conflicts: [conflict(ENGINE), conflict(ADMIN)],
      }),
    );
    const { tab } = await openTab();
    const stakes = tab.getByRole("region", { name: "Ce que cette mise à jour touche" });
    await expect.element(stakes).toMatchTextContent(/Le moteur des workflows/);
    const cards = [...stakes.element().querySelectorAll("details")].map(
      (card) => card.parentElement!,
    );
    expect(cards.length).toBeGreaterThanOrEqual(3);
    const boxes = () => cards.map((card) => card.getBoundingClientRect());
    const before = boxes();
    // One column: same left edge and width, each below the one before (no two side by side).
    for (const box of before) {
      expect(box.left).toBe(before[0]!.left);
      expect(box.width).toBe(before[0]!.width);
    }
    before
      .slice(1)
      .forEach((box, index) => expect(box.top).toBeGreaterThanOrEqual(before[index]!.bottom));
    // Opening one moves the ones under it and stretches none of the others.
    await stakes
      .getByText(/Le moteur des workflows/)
      .first()
      .click();
    const after = boxes();
    expect(after[0]!.height).toBeGreaterThan(before[0]!.height);
    after.slice(1).forEach((box, index) => expect(box.height).toBe(before[index + 1]!.height));
  });

  it("shows no risk note for an update with neither conflict nor migration", async () => {
    serve(() => outdated());
    const { tab } = await openTab();
    const stakes = tab.getByRole("region", { name: "Ce que cette mise à jour touche" });

    await expect.element(stakes).toMatchTextContent(/Configuration/);
    expect(stakes.getByRole("note").query()).toBeNull();
  });

  it("waits for each conflict to be settled", async () => {
    const { sent } = serve(() => outdated({ conflicts: [conflict(ENGINE), conflict(ADMIN)] }));
    const { tab, save } = await openTab();
    await expect.element(save).toBeDisabled();
    await expect
      .element(tab.getByRole("region", { name: "La version de l'outil aujourd'hui" }))
      .toMatchTextContent(/tries = 3/);
    await expect
      .element(tab.getByRole("region", { name: "dev (votre version)" }))
      .toMatchTextContent(/tries = 2/);
    await tab.getByRole("button", { name: "Garder la version de l'outil" }).click();
    const files = tab.getByRole("list", { name: "Conflits à régler" });
    await expect.element(files).toMatchTextContent(/Comme la version de l'outil/);

    // A text with git's marks, the tool's named as it names them, is not settled.
    await files.getByRole("button", { name: /admin\.controller\.ts/ }).click();
    await tab.getByRole("button", { name: "Écrire le texte" }).click();
    await expect.element(files).toMatchTextContent(/Marques à retirer/);
    await expect.element(save).toBeDisabled();
    await tab.getByRole("button", { name: "Garder dev" }).click();
    await save.click();
    await expect.poll(() => sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      files: [
        { path: ENGINE, keep: "target" },
        { path: ADMIN, keep: "source" },
      ],
    });
  });

  it("says when there is nothing to take, and what the tool did not write", async () => {
    serve((branch) =>
      outdated({ state: "up_to_date", branch, merge: null, files: { total: 0, items: [] } }),
    );
    const { screen, tab, save } = await openTab();
    expect(save.query()).toBeNull();
    await tab.getByRole("button", { name: "Branche à mettre à jour" }).click();
    await screen.getByRole("option", { name: /^main/ }).click();
    await expect.element(tab.getByText("Le code de l'outil est à jour sur main.")).toBeVisible();
    await screen.unmount();

    serve((branch) => outdated({ state: "foreign", branch, merge: null }));
    const foreign = await openTab();
    await expect
      .element(foreign.tab.getByText(/L'outil n'a pas écrit le code de dev/))
      .toBeVisible();
  });

  it("compares again a branch that moved, the choices kept where the file stayed the same", async () => {
    let revision = "1";
    const { asked } = serve(
      () => outdated({ conflicts: [conflict(ENGINE), conflict(ADMIN, revision)] }),
      () => {
        revision = "2";
        return HttpResponse.json(
          { statusCode: 409, problem: "branch_moved", message: "moved" },
          { status: 409 },
        );
      },
    );
    const { tab, save } = await openTab();
    await tab.getByRole("button", { name: "Garder dev" }).click();
    await tab.getByRole("button", { name: /admin\.controller\.ts/ }).click();
    await tab.getByRole("button", { name: "Garder dev" }).click();
    await save.click();
    await expect
      .element(tab.getByRole("alert"))
      .toMatchTextContent(/dev a changé entre-temps : la comparaison est refaite/);
    await expect.poll(() => asked).toEqual(["dev", "dev"]);
    await expect.element(tab.getByText("Réglés : 1 sur 2")).toBeVisible();
  });

  it("says the branch it made, and where to review it", async () => {
    serve(() => outdated());
    const { tab, save } = await openTab();
    await save.click();
    await expect
      .element(tab.getByRole("alert"))
      .toMatchTextContent(/La branche mise-a-jour-outil est prête/);
    await expect
      .element(tab.getByRole("link", { name: "Ouvrir mise-a-jour-outil dans l'éditeur" }))
      .toBeVisible();
  });

  it("says the server's refusal when the branch could not be made", async () => {
    serve(
      () => outdated(),
      () =>
        HttpResponse.json(
          { statusCode: 503, problem: "executor_unavailable", message: "down" },
          { status: 503 },
        ),
    );
    const refused = await openTab();
    await refused.save.click();
    await expect.element(refused.tab.getByRole("alert")).toBeVisible();
    await expect.element(refused.save).toBeEnabled();
  });
});
