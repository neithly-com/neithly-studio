import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it, onTestFinished } from "vitest";
import { page } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { ConfirmationsConfirmationsItem as Request } from "#src/api/generated/api.schemas";
import { project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

// What an assistant asks of the person of its key (ADR 0111).

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

const ID = "33333333-3333-4333-8333-333333333333";
const JOB = "44444444-4444-4444-8444-444444444444";
const MERGE: Request["action"] = {
  kind: "merge",
  source: "ia/commandes",
  target: "dev",
  expected: { source: "a".repeat(40), target: "b".repeat(40) },
};
const LOSS: Request["warnings"][number] = {
  kind: "migrations",
  warnings: [
    { kind: "drop_column", path: "m.sql", table: "orders", column: "note" },
    { kind: "drop_table", path: "m.sql", table: "old_carts" },
  ],
};

/** The API with one request waiting, answered once: `answer` is how it stands after. */
function asked(over: Partial<Request>, answer: Partial<Request> = {}) {
  const now = Date.now();
  const request: Request = {
    id: ID,
    projectId: project.id,
    keyName: "Claude Code",
    action: MERGE,
    warnings: [LOSS],
    askedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 13.5 * 60_000).toISOString(),
    state: "waiting",
    ...over,
  };
  const sent: string[] = [];
  worker.use(
    http.get("*/confirmations", () =>
      HttpResponse.json({ confirmations: sent.length === 0 ? [request] : [] }),
    ),
    http.post(`*/projects/${project.id}/confirmations/${ID}/:how`, ({ params }) => {
      sent.push(String(params["how"]));
      const state = params["how"] === "refuse" ? "refused" : "done";
      return HttpResponse.json({ ...request, state, ...answer });
    }),
  );
  return sent;
}

async function openRequest() {
  const screen = await renderApp("/");
  await screen.getByRole("button", { name: "Voir la demande" }).click();
  await expect.element(page.getByRole("alertdialog")).toBeVisible();
  return screen;
}
const dialog = () => page.getByRole("alertdialog");

describe("what an assistant asks of the person of its key", () => {
  it("says nothing while nothing waits", async () => {
    const screen = await renderApp("/");
    await expect.element(screen.getByRole("heading", { name: "Projets", level: 1 })).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Voir la demande" }))
      .not.toBeInTheDocument();
  });

  it("says across the page what it asks, then what the merge would lose, and does it", async () => {
    const sent = asked({});
    const screen = await renderApp("/");
    await expect
      .element(screen.getByText(/L'IA connectée avec votre clé « Claude Code »/))
      .toHaveTextContent(
        "L'IA connectée avec votre clé « Claude Code » demande votre accord pour fusionner ia/commandes dans dev.",
      );
    await screen.getByRole("button", { name: "Voir la demande" }).click();

    await expect
      .element(dialog().getByRole("heading", { name: "Laisser l'IA fusionner cette branche ?" }))
      .toBeVisible();
    await expect.element(dialog().getByText("ia/commandes → dev")).toBeVisible();
    await expect
      .element(
        dialog().getByText("La fusion apporte des migrations qui suppriment des données de dev"),
      )
      .toBeVisible();
    await expect.element(dialog().getByText("orders.note")).toBeVisible();
    await expect.element(dialog().getByText("Expire dans 14 min")).toBeVisible();
    // The safe way out has the focus.
    await expect.element(dialog().getByRole("button", { name: "Refuser" })).toHaveFocus();

    await dialog().getByRole("button", { name: "Autoriser la fusion" }).click();
    await expect.element(dialog()).not.toBeInTheDocument();
    await expect.element(screen.getByText("ia/commandes fusionnée dans dev.")).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Voir la demande" }))
      .not.toBeInTheDocument();
    expect(sent).toEqual(["authorize"]);
  });

  it("refuses, and says that the assistant is told", async () => {
    const sent = asked({});
    const screen = await openRequest();
    await dialog().getByRole("button", { name: "Refuser" }).click();
    await expect.element(dialog()).not.toBeInTheDocument();
    await expect.element(screen.getByText("Demande refusée. L'IA est prévenue.")).toBeVisible();
    expect(sent).toEqual(["refuse"]);
  });

  it("says that nothing was done when the branch changed since", async () => {
    asked({}, { state: "stale", failure: { problem: "branch_moved", message: "moved" } });
    await openRequest();
    await dialog().getByRole("button", { name: "Autoriser la fusion" }).click();
    await expect
      .element(dialog().getByRole("heading", { name: "Cette demande n'est plus valable" }))
      .toBeVisible();
    await expect.element(dialog().getByText(/Rien n'a été fusionné/)).toBeVisible();
    await dialog().getByRole("button", { name: "Fermer" }).click();
    await expect.element(dialog()).not.toBeInTheDocument();
  });

  it("says why what was authorised did not go through", async () => {
    asked({}, { state: "failed", failure: { problem: "unexpected", message: "x" } });
    await openRequest();
    await dialog().getByRole("button", { name: "Autoriser la fusion" }).click();
    await expect
      .element(dialog().getByText("Quelque chose a échoué dans l'outil : son journal dit quoi."))
      .toBeVisible();
  });

  it("keeps the request open when the server does not answer", async () => {
    asked({});
    worker.use(http.post("*/confirmations/:id/authorize", () => HttpResponse.error()));
    await openRequest();
    await dialog().getByRole("button", { name: "Autoriser la fusion" }).click();
    await expect.element(dialog().getByRole("alert").last()).toBeVisible();
    await expect
      .element(dialog().getByRole("button", { name: "Autoriser la fusion" }))
      .toBeEnabled();
  });

  it("shows what a commit holds: the secret, what the checks wrote, what the assistant reports", async () => {
    worker.use(
      http.get(`*/repository/jobs/${JOB}`, () =>
        HttpResponse.json({
          id: JOB,
          kind: "checks",
          branch: "ia/commandes",
          commit: "a".repeat(40),
          status: "failed",
          createdAt: new Date().toISOString(),
          startedAt: null,
          endedAt: null,
          steps: [
            { name: "checks", status: "failed", exitCode: 1, output: "checkout.ts: error TS2304" },
          ],
        }),
      ),
    );
    asked({
      action: {
        kind: "commit",
        branch: "ia/commandes",
        parent: "a".repeat(40),
        message: "feat: pay",
        paths: ["src/pay.ts"],
      },
      warnings: [
        { kind: "secrets", findings: [{ path: "src/pay.ts", line: 3, kind: "stripe_key" }] },
        { kind: "checks_failed", jobId: JOB, step: "checks" },
        { kind: "reported", problems: ["src/pay.ts: Date.now() dans run()"] },
      ],
    });
    await openRequest();
    for (const text of [
      "Laisser l'IA committer ces fichiers ?",
      /la ligne 3 ressemble à une clé secrète Stripe/,
      "Les contrôles de ces fichiers ont échoué",
      "checkout.ts: error TS2304",
      "src/pay.ts: Date.now() dans run()",
      "feat: pay",
    ]) {
      await expect.element(dialog().getByText(text)).toBeInTheDocument();
    }
    await expect
      .element(dialog().getByRole("button", { name: "Autoriser le commit" }))
      .toBeVisible();
    await expect.element(dialog().getByRole("button", { name: "Refuser" })).toHaveFocus();
  });

  it("says that what the checks wrote is being read, then that it could not be", async () => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    // MSW stops only once every request it holds is answered.
    onTestFinished(() => answer());
    worker.use(
      http.get(`*/repository/jobs/${JOB}`, async () => {
        await held;
        return HttpResponse.json({ code: "no_such_job", message: "gone" }, { status: 404 });
      }),
    );
    asked({ warnings: [{ kind: "checks_failed", jobId: JOB, step: "checks" }] });
    await openRequest();
    await expect.element(dialog().getByText("Lecture de ce qu'ils ont écrit…")).toBeVisible();
    answer();
    await expect
      .element(dialog().getByText("Ce qu'ils ont écrit n'a pas pu être lu."))
      .toBeVisible();
  });

  it("asks to deploy Dev without the migration it lacks", async () => {
    asked({
      action: { kind: "deploy", branch: "dev", commit: "a".repeat(40) },
      warnings: [{ kind: "migration_unwritten" }],
    });
    await openRequest();
    await expect
      .element(dialog().getByText("La migration de la branche n'a pas pu être écrite"))
      .toBeVisible();
    await expect
      .element(dialog().getByRole("button", { name: "Autoriser le déploiement" }))
      .toBeVisible();
  });

  it("fits a phone, its buttons in view", async () => {
    await page.viewport(390, 844);
    asked({});
    await openRequest();
    const button = dialog().getByRole("button", { name: "Autoriser la fusion" });
    await expect.element(button).toBeInViewport({ ratio: 1 });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  });
});
