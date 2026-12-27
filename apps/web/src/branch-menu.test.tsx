// The branch of the editor and its menu (mockup F-branches, lot 6 of the big test): the branch
// worked on, the others in folders by their « / », the branches of the environments with their
// names and their protection; a branch chosen, searched, or created from another; the branch
// worked on downloaded or deleted (#490).
import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { BranchDeletion, Project, Repository } from "#src/api/generated/api.schemas";
import { linkedRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";

const [local] = project.environments;
/** Local runs dev; Staging and Production run their branches, protected. */
const withEnvironments: Project = {
  ...project,
  environments: [
    { ...local!, branch: "dev" },
    {
      ...local!,
      id: "0198f0b2-0000-7000-8000-0000000000b1",
      slug: "staging",
      name: "Staging",
      branch: "staging",
      protected: true,
    },
    {
      ...local!,
      id: "0198f0b2-0000-7000-8000-0000000000b2",
      slug: "production",
      name: "Production",
      branch: "main",
      protected: true,
    },
  ],
};

const START = [
  "dev",
  "feature/invoices-pdf",
  "feature/notify",
  "fix/a",
  "fix/b",
  "main",
  "release",
  "staging",
];
/** The branches the fake API holds: a branch created goes in. */
let branches = [...START];
/** What « Créer la branche » sent. */
const created: unknown[] = [];

const repository = (): Repository => ({
  ...linkedRepository,
  workspace: {
    defaultBranch: "dev",
    branches: branches.map((name) => ({ name, head: HEAD })),
  },
});

const worker = mockApi(
  getListProjectsMockHandler({ projects: [withEnvironments] }),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository())),
  http.post("*/projects/:projectId/repository/branches", async ({ request }) => {
    const body = (await request.json()) as { name: string; from: string };
    created.push(body);
    if (body.name === "taken") {
      return HttpResponse.json(
        { statusCode: 409, problem: "branch_exists", message: "The branch exists" },
        { status: 409 },
      );
    }
    branches = [...branches, body.name];
    return HttpResponse.json({ name: body.name, head: HEAD, pushed: true }, { status: 201 });
  }),
  http.get("*/projects/:projectId/repository/drafts", ({ request }) =>
    HttpResponse.json({
      branch: new URL(request.url).searchParams.get("branch"),
      head: HEAD,
      drafts: [],
    }),
  ),
  http.get("*/projects/:projectId/repository/tree", ({ request }) => {
    const url = new URL(request.url);
    return HttpResponse.json({
      branch: url.searchParams.get("branch"),
      path: url.searchParams.get("path") ?? "",
      entries: [{ name: "README.md", path: "README.md", type: "file", size: 10 }],
    });
  }),
);

const editor = "/projects/boutique/editor";

type Screen = Awaited<ReturnType<typeof renderApp>>;

async function openMenu(screen: Screen, branch: string) {
  await screen.getByRole("button", { name: `Branche : ${branch}` }).click();
  const list = screen.getByRole("listbox", { name: "Branches" });
  await expect.element(list).toBeVisible();
  return list;
}

const names = (list: ReturnType<Screen["getByRole"]>) =>
  list
    .getByRole("option")
    .elements()
    .map((option) => option.getAttribute("aria-label") ?? option.textContent);

function reset() {
  branches = [...START];
  created.length = 0;
  worker.resetHandlers();
}

describe("the branch menu of the editor", () => {
  it("shows the branch worked on, the others in folders by their « / », and the environments' branches with their environments and their protection", async () => {
    reset();
    const screen = await renderApp(`${editor}?branch=feature/notify`);
    const list = await openMenu(screen, "feature/notify");
    await expect
      .element(screen.getByRole("combobox", { name: "Chercher une branche" }))
      .toHaveFocus();

    expect(names(list)).toEqual([
      "feature/notify, branche de travail",
      "Dossier feature/",
      "feature/invoices-pdf",
      "Dossier fix/, 2 branches",
      "release",
      "dev, par défaut, Local",
      "staging, Staging, protégée : elle s'ouvre en lecture seule",
      "main, Production, protégée : elle s'ouvre en lecture seule",
      "Créer une branche depuis…",
      "Fusionner dans une autre branche…",
      // The branch worked on is managed here (#490): no environment runs it.
      "Supprimer la branche feature/notify",
    ]);
    // The folder of the branch worked on is open, the others closed; a click opens one.
    await expect
      .element(list.getByRole("option", { name: "Dossier feature/" }))
      .toHaveAttribute("aria-expanded", "true");
    await list.getByRole("option", { name: "Dossier fix/, 2 branches" }).click();
    await expect.element(list.getByRole("option", { name: "fix/b" })).toBeVisible();
    await expect
      .element(list.getByRole("option", { name: "Dossier fix/" }))
      .toHaveAttribute("aria-expanded", "true");
  });

  it("marks a protected branch with a read-only badge, and names one environment and how many more", async () => {
    reset();
    const [dev, staging, production] = withEnvironments.environments;
    // Dev is followed by Local and by two more environments.
    worker.use(
      getListProjectsMockHandler({
        projects: [
          {
            ...withEnvironments,
            environments: [
              dev!,
              { ...dev!, id: "0198f0b2-0000-7000-8000-0000000000b3", slug: "qa", name: "QA" },
              { ...dev!, id: "0198f0b2-0000-7000-8000-0000000000b4", slug: "demo", name: "Démo" },
              staging!,
              production!,
            ],
          },
        ],
      }),
    );
    const screen = await renderApp(editor);
    const list = await openMenu(screen, "dev");

    const staged = list.getByRole("option", { name: /^staging,/ });
    await expect.element(staged).toMatchTextContent(/^staging\s*Lecture seule\s*Staging$/);
    // The whole list for whoever hears it.
    await expect
      .element(
        list
          .getByRole("option", {
            name: "dev, branche de travail, par défaut, Local · QA · Démo",
          })
          .first(),
      )
      .toMatchTextContent(/^dev\s*Local \+2 autres$/);
  });

  it("scrolls only the branches of the repository: the branch worked on and « Créer une branche depuis… » stay", async () => {
    reset();
    branches = [...START, ...Array.from({ length: 40 }, (_, index) => `topic-${index}`)];
    const screen = await renderApp(editor);
    const list = await openMenu(screen, "dev");
    const scroller = list.element().querySelector<HTMLElement>("[data-branches]")!;
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    expect(list.element().scrollHeight).toBe(list.element().clientHeight);

    const inside = (option: string) => {
      const box = list
        .getByRole("option", { name: option })
        .first()
        .element()
        .getBoundingClientRect();
      const frame = list.element().getBoundingClientRect();
      return box.top >= frame.top && box.bottom <= frame.bottom;
    };
    expect(inside("Créer une branche depuis…")).toBe(true);
    expect(inside("dev, branche de travail, par défaut, Local")).toBe(true);
    // The keys reach it from the last branch, scrolled to.
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    await expect
      .element(list.getByRole("option", { name: "Créer une branche depuis…" }))
      .toHaveAttribute("aria-selected", "true");
    scroller.scrollTop = scroller.scrollHeight;
    expect(inside("Créer une branche depuis…")).toBe(true);
    expect(inside("dev, branche de travail, par défaut, Local")).toBe(true);
  });

  it("opens a branch chosen with a click, or with the keys after a search", async () => {
    reset();
    const screen = await renderApp(editor);
    let list = await openMenu(screen, "dev");
    await list.getByRole("option", { name: "release" }).click();
    await expect
      .element(screen.getByRole("tree", { name: "Fichiers de la branche release" }))
      .toBeVisible();
    expect(screen.router.state.location.search).toEqual({ branch: "release" });
    await expect.element(list).not.toBeInTheDocument();

    list = await openMenu(screen, "release");
    await userEvent.keyboard("zzz");
    await expect.element(screen.getByText("Aucune branche ne répond à « zzz ».")).toBeVisible();
    await userEvent.keyboard("{Backspace}{Backspace}{Backspace}inv");
    expect(names(list)).toEqual([
      "feature/invoices-pdf",
      "Créer une branche depuis…",
      "Fusionner dans une autre branche…",
      "Supprimer la branche release",
    ]);
    await userEvent.keyboard("{Enter}");
    await expect
      .element(screen.getByRole("tree", { name: "Fichiers de la branche feature/invoices-pdf" }))
      .toBeVisible();
    // Down goes past the first, then round from the last to the first.
    list = await openMenu(screen, "feature/invoices-pdf");
    // main, « Créer… », « Fusionner… », « Supprimer la branche feature/invoices-pdf », then main.
    await userEvent.keyboard("main{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");
    await expect
      .element(screen.getByRole("tree", { name: "Fichiers de la branche main" }))
      .toBeVisible();
    await expect.element(screen.getByText(/Lecture seule : branche protégée/)).toBeVisible();
  });

  it("creates a branch from the default one, and goes on it", async () => {
    reset();
    const screen = await renderApp(`${editor}?branch=feature/notify`);
    const list = await openMenu(screen, "feature/notify");
    await list.getByRole("option", { name: "Créer une branche depuis…" }).click();
    const dialog = screen.getByRole("dialog", { name: "Créer une branche" });
    await expect.element(dialog).toBeVisible();
    await expect
      .element(dialog.getByRole("button", { name: "Partir de" }))
      .toHaveTextContent("dev");
    // A window that creates has no help under its fields; its name wears the Required tag.
    await expect.element(dialog.getByText("Obligatoire")).toBeVisible();
    await expect
      .element(dialog.getByRole("textbox", { name: "Nom" }))
      .not.toHaveAccessibleDescription(/\S/);
    await expect
      .element(dialog.getByRole("switch", { name: "Passer sur cette branche" }))
      .toBeChecked();

    await dialog.getByRole("textbox", { name: "Nom" }).fill("feature/receipts");
    await dialog.getByRole("button", { name: "Créer la branche" }).click();

    await expect
      .element(screen.getByRole("tree", { name: "Fichiers de la branche feature/receipts" }))
      .toBeVisible();
    expect(created).toEqual([{ name: "feature/receipts", from: "dev" }]);
    await expect.element(dialog).not.toBeInTheDocument();
    // Read again, the repository has it: held, so pinned above and not repeated in its folder.
    const again = await openMenu(screen, "feature/receipts");
    await expect
      .element(again.getByRole("option", { name: "feature/receipts, branche de travail" }))
      .toBeVisible();
    expect(
      again.getByRole("option", { name: "feature/receipts, branche de travail" }).elements(),
    ).toHaveLength(1);
  });

  // A project the tool made has the code it started with on its default branch: a branch made from
  // there lacked all the work (test of 2026-12-15, K28).
  it("starts from the branch of Dev when the default one is another's (K28)", async () => {
    reset();
    const [local] = withEnvironments.environments;
    worker.use(
      getListProjectsMockHandler({
        projects: [
          {
            ...withEnvironments,
            environments: [
              ...withEnvironments.environments,
              { ...local!, id: "0198f0b2-0000-7000-8000-0000000000b3", slug: "dev", name: "Dev" },
            ],
          },
        ],
      }),
      http.get("*/projects/:projectId/repository", () => {
        const read = repository();
        return HttpResponse.json({
          ...read,
          workspace: { ...read.workspace!, defaultBranch: "main" },
        });
      }),
    );
    const screen = await renderApp(`${editor}?branch=feature/notify`);
    const list = await openMenu(screen, "feature/notify");
    await list.getByRole("option", { name: "Créer une branche depuis…" }).click();
    const dialog = screen.getByRole("dialog", { name: "Créer une branche" });
    await expect
      .element(dialog.getByRole("button", { name: "Partir de" }))
      .toHaveTextContent("dev");
  });

  it("stays on the branch when asked, from the branch chosen to start from", async () => {
    reset();
    const screen = await renderApp(`${editor}?branch=feature/notify`);
    const list = await openMenu(screen, "feature/notify");
    await list.getByRole("option", { name: "Créer une branche depuis…" }).click();
    const dialog = screen.getByRole("dialog", { name: "Créer une branche" });
    await dialog.getByRole("textbox", { name: "Nom" }).fill("hotfix");
    // The same list as the editor's: searched, then picked.
    await dialog.getByRole("button", { name: "Partir de" }).click();
    await userEvent.keyboard("main");
    await screen.getByRole("option", { name: /^main/ }).click();
    await expect
      .element(dialog.getByRole("button", { name: "Partir de" }))
      .toHaveTextContent("main");
    await dialog.getByRole("switch", { name: "Passer sur cette branche" }).click();
    await dialog.getByRole("button", { name: "Créer la branche" }).click();

    await expect.element(dialog).not.toBeInTheDocument();
    expect(created).toEqual([{ name: "hotfix", from: "main" }]);
    expect(screen.router.state.location.search).toEqual({ branch: "feature/notify" });
    const again = await openMenu(screen, "feature/notify");
    await expect.element(again.getByRole("option", { name: "hotfix" })).toBeVisible();
  });

  it("says why a branch is not created, before sending it or after, and keeps what was typed", async () => {
    reset();
    const screen = await renderApp(editor);
    const list = await openMenu(screen, "dev");
    await list.getByRole("option", { name: "Créer une branche depuis…" }).click();
    const dialog = screen.getByRole("dialog", { name: "Créer une branche" });
    const name = dialog.getByRole("textbox", { name: "Nom" });
    const create = dialog.getByRole("button", { name: "Créer la branche" });

    await name.fill("mauvais nom");
    await create.click();
    await expect
      .element(name)
      .toHaveAccessibleDescription("Lettres sans accent, chiffres, « . », « _ », « - » et « / »");
    await expect.element(name).toHaveAttribute("aria-invalid", "true");

    await name.fill("release");
    await create.click();
    await expect.element(name).toHaveAccessibleDescription("Cette branche existe déjà.");
    expect(created).toEqual([]);

    // The repository the page read did not have it: the API says it.
    await name.fill("taken");
    await create.click();
    await expect.element(dialog.getByText("Cette branche existe déjà.")).toBeVisible();
    expect(created).toEqual([{ name: "taken", from: "dev" }]);
    await expect.element(name).toHaveValue("taken");
    expect(screen.router.state.location.search).toEqual({});
  });
});

describe("the branch worked on, managed from its menu (#490)", () => {
  const FEATURE = "2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c";
  const deletion = (more: Partial<BranchDeletion> = {}): BranchDeletion => ({
    branch: "feature/notify",
    head: FEATURE,
    commits: { total: 0, items: [] },
    drafts: 0,
    draftPaths: [],
    ...more,
  });
  const commit = (subject: string) => ({
    sha: FEATURE,
    parents: [],
    author: { name: "Ada", email: "ada@example.com" },
    date: "2026-12-15T07:00:00.000Z",
    subject,
  });

  /** Serves the deletion of `feature/notify`, with or without a remote. */
  function serve(answer: BranchDeletion, remote = true) {
    const sent: unknown[] = [];
    worker.use(
      http.get("*/projects/:projectId/repository", () =>
        HttpResponse.json(remote ? repository() : { ...repository(), remote: null }),
      ),
      http.get("*/projects/:projectId/repository/branches/deletion", ({ request }) =>
        new URL(request.url).searchParams.get("branch") === "feature/notify"
          ? HttpResponse.json(answer)
          : HttpResponse.json({}, { status: 404 }),
      ),
      http.post("*/projects/:projectId/repository/branches/delete", async ({ request }) => {
        sent.push(await request.json());
        branches = branches.filter((name) => name !== "feature/notify");
        return HttpResponse.json({ name: "feature/notify", head: FEATURE, pushed: remote });
      }),
    );
    return sent;
  }

  it("offers the code of the branch as a zip while the project has no remote", async () => {
    reset();
    serve(deletion(), false);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    onTestFinished(() => click.mockRestore());
    const screen = await renderApp(`${editor}?branch=feature/notify`);
    const list = await openMenu(screen, "feature/notify");
    await list.getByRole("option", { name: "Télécharger le code de feature/notify" }).click();
    expect(click).toHaveBeenCalledTimes(1);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(
      `/api/projects/${project.id}/repository/archive?branch=feature%2Fnotify`,
    );
    expect(link.hasAttribute("download")).toBe(true);
  });

  it("offers no zip once the project has a remote: a clone gets its code", async () => {
    reset();
    const screen = await renderApp(`${editor}?branch=feature/notify`);
    const list = await openMenu(screen, "feature/notify");
    expect(names(list)).not.toContain("Télécharger le code de feature/notify");
  });

  it("deletes a merged one on a plain yes, then opens the default branch; never the branch of an environment", async () => {
    reset();
    const sent = serve(deletion(), false);
    const screen = await renderApp(`${editor}?branch=feature/notify`);
    const list = await openMenu(screen, "feature/notify");
    await list.getByRole("option", { name: "Supprimer la branche feature/notify" }).click();

    const dialog = screen.getByRole("alertdialog", {
      name: "Supprimer la branche feature/notify ?",
    });
    await expect
      .element(dialog.getByText("Rien ne se perd : ses commits sont tous sur une autre branche."))
      .toBeVisible();
    expect(dialog.getByRole("textbox").query()).toBeNull();
    // It has no remote: nothing is said of one.
    expect(dialog.getByText(/dépôt distant/).query()).toBeNull();
    await dialog.getByRole("button", { name: "Supprimer la branche" }).click();

    await expect.element(screen.getByRole("button", { name: "Branche : dev" })).toBeVisible();
    expect(sent).toEqual([{ name: "feature/notify", expected: FEATURE, unmerged: false }]);
    // dev is the branch of Local: it is not offered.
    const devList = await openMenu(screen, "dev");
    expect(names(devList).some((name) => name?.startsWith("Supprimer"))).toBe(false);
  });

  it("asks the name of one whose commits would be lost, and says its drafts and the remote", async () => {
    reset();
    const sent = serve(
      deletion({
        commits: { total: 3, items: [commit("feat: les commandes"), commit("feat: le panier")] },
        drafts: 2,
        draftPaths: ["src/orders.ts", "src/cart.ts"],
      }),
    );
    const screen = await renderApp(`${editor}?branch=feature/notify`);
    const list = await openMenu(screen, "feature/notify");
    await list.getByRole("option", { name: "Supprimer la branche feature/notify" }).click();
    const dialog = screen.getByRole("alertdialog");
    await expect.element(dialog.getByText("Commits perdus")).toBeVisible();
    await expect.element(dialog.getByText("3", { exact: true })).toBeVisible();
    await expect.element(dialog.getByText("feat: les commandes")).toBeVisible();
    await expect.element(dialog.getByText("Et 1 de plus.")).toBeVisible();
    await expect.element(dialog.getByText("Brouillons à déplacer", { exact: true })).toBeVisible();
    await expect.element(dialog.getByText("src/orders.ts")).toBeVisible();
    await expect.element(dialog.getByText("src/cart.ts")).toBeVisible();
    await expect
      .element(dialog.getByText("Elle est supprimée du dépôt distant aussi."))
      .toBeVisible();

    const confirm = dialog.getByRole("button", { name: "Supprimer la branche" });
    await expect.element(confirm).toBeDisabled();
    const typed = dialog.getByRole("textbox", { name: /tapez le nom de la branche/ });
    await typed.fill("feature");
    await expect.element(confirm).toBeDisabled();
    await typed.fill("feature/notify");
    await confirm.click();
    await expect.element(dialog).not.toBeInTheDocument();
    expect(sent).toEqual([{ name: "feature/notify", expected: FEATURE, unmerged: true }]);
  });

  it("says why the server refused, and stays on the branch", async () => {
    reset();
    serve(deletion());
    worker.use(
      http.post("*/projects/:projectId/repository/branches/delete", () =>
        HttpResponse.json(
          { statusCode: 424, problem: "remote_refused", message: "pre-receive hook declined" },
          { status: 424 },
        ),
      ),
    );
    const screen = await renderApp(`${editor}?branch=feature/notify`);
    const list = await openMenu(screen, "feature/notify");
    await list.getByRole("option", { name: "Supprimer la branche feature/notify" }).click();
    const dialog = screen.getByRole("alertdialog");
    await dialog.getByRole("button", { name: "Supprimer la branche" }).click();
    await expect
      .element(dialog.getByRole("alert"))
      .toHaveTextContent(
        "Le dépôt distant a refusé : ses règles (une protection, un hook) disent pourquoi. Rien n'a changé.",
      );
    expect(screen.router.state.location.search).toEqual({ branch: "feature/notify" });
  });
});
