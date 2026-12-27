import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it, onTestFinished } from "vitest";
import { userEvent } from "vitest/browser";

import {
  getListProjectsMockHandler,
  getReadEnvironmentHealthMockHandler,
  getRecordProjectOpenedMockHandler,
} from "#src/api/generated/api.msw";
import type { Project } from "#src/api/generated/api.schemas";
import { getPreferences, setPreferences } from "#src/lib/preferences";
import { healthFrom, PROJECT, project, signedIn, up } from "#src/test-fixtures";
import { mockApi, pickFacet, renderApp } from "#src/testing";

// The cards of the home page and what finds a project among them (P2 C of the big test).

const DEV = "0198f0b2-0000-7000-8000-0000000000d1";

/**
 * Boutique as its settings describe it: after Local and Production, a Dev the tool deploys, then a
 * Staging and a Recette, one more than its card holds.
 */
const boutique: Project = {
  ...project,
  description: "La boutique en ligne : commandes, paiements et livraisons de la marque.",
  tags: ["e-commerce", "client"],
  group: "Clients",
  environments: [
    ...project.environments,
    {
      ...project.environments[0]!,
      id: DEV,
      slug: "dev",
      name: "Dev",
      color: "teal",
      deployedByTool: true,
      deployments: [],
    },
    ...(["staging", "recette"] as const).map((slug, index) => ({
      ...project.environments[0]!,
      id: `0198f0b2-0000-7000-8000-0000000000e${index}`,
      slug,
      name: slug === "staging" ? "Staging" : "Recette",
      deployments: [],
    })),
  ],
};

/** A project of the group Interne, with no environment yet. */
const atelier: Project = {
  ...project,
  id: "0198f0b2-0000-7000-8000-0000000000a2",
  slug: "atelier",
  name: "Atelier",
  icon: "flask-conical",
  color: "teal",
  tags: ["Interne"],
  group: "Interne",
  environments: [],
};

/** A project in no group, whose name has an accent. */
const ecole: Project = {
  ...project,
  id: "0198f0b2-0000-7000-8000-0000000000a3",
  slug: "ecole",
  name: "École",
  description: "Les inscriptions des élèves.",
  tags: ["client", "interne"],
};

const worker = mockApi(
  getListProjectsMockHandler({ projects: [boutique, atelier, ecole] }),
  getReadEnvironmentHealthMockHandler(healthFrom(up)),
);

/** The names of the cards shown, in their order. */
const cards = () =>
  [...document.querySelectorAll("main li > div > :is(h2, h3)")].map(
    (heading) => heading.textContent,
  );

/** The card of a project, by its name, once it shows. */
const cardOf = (name: string) =>
  [...document.querySelectorAll("main li > div > :is(h2, h3)")]
    .find((heading) => heading.textContent === name)
    ?.closest("li");

describe("the card of a project", () => {
  it("turns the mark of an environment while it is asked, then shows the state found", async () => {
    let answer: (() => void) | undefined;
    const asked = new Promise<void>((resolve) => {
      answer = resolve;
    });
    // Its answer is held until the test has seen the mark turn, and given before it ends.
    onTestFinished(() => answer?.());
    worker.use(
      http.get("*/projects/:projectId/environments/:environmentId/health", async () => {
        await asked;
        return HttpResponse.json(healthFrom(up));
      }),
    );
    const screen = await renderApp("/");
    const pill = screen
      .getByRole("list", { name: "Environnements de Boutique" })
      .getByRole("link")
      .first();
    await expect
      .poll(() => pill.element().querySelector(".motion-safe\\:animate-turn"))
      .not.toBeNull();
    answer!();
    await expect.poll(() => pill.element().querySelector(".motion-safe\\:animate-turn")).toBeNull();
  });

  it("shows its name, its tags, what it is for, a pill per environment and the ways to its pages", async () => {
    const screen = await renderApp("/");
    const name = screen.getByRole("heading", { name: "Boutique", exact: true });
    await expect.element(name).toBeVisible();
    // Under the heading of its group.
    expect(name.element().tagName).toBe("H3");
    const card = cardOf("Boutique")!;

    const tags = screen.getByRole("list", { name: "Tags de Boutique" });
    expect(
      tags
        .getByRole("listitem")
        .elements()
        .map((tag) => tag.textContent),
    ).toEqual(["e-commerce", "client"]);
    const description = screen.getByText(boutique.description);
    await expect.element(description).toBeVisible();
    await expect.element(description).toHaveAttribute("title", boutique.description);

    const environments = screen.getByRole("list", { name: "Environnements de Boutique" });
    // Local, each person's own, is left out: those the project deploys, in their order, each
    // named with its whole state (its accessible name comes from its content, never a label, and
    // it holds no native `title`; its name, which can be cut, keeps its whole value in its own
    // title), three at most; then « +1 », Recette, to the page that shows them all.
    const said = [
      "Production : 3 échoués en 24 h, 2 en cours, 1 en attente d'un événement",
      "Dev : 3 échoués en 24 h, 2 en cours, 1 en attente d'un événement",
      "Staging : 3 échoués en 24 h, 2 en cours, 1 en attente d'un événement",
    ];
    const pills = environments.getByRole("link").elements();
    expect(pills).toHaveLength(said.length + 1);
    for (const pill of pills) expect(pill.hasAttribute("title")).toBe(false);
    for (const pill of pills.slice(0, said.length))
      expect(pill.hasAttribute("aria-label")).toBe(false);
    expect(
      pills
        .slice(0, said.length)
        .map((pill) => pill.querySelector("[title]")?.getAttribute("title")),
    ).toEqual(["Production", "Dev", "Staging"]);
    for (const name of said) {
      await expect.element(environments.getByRole("link", { name, exact: true })).toBeVisible();
    }
    const all = environments.getByRole("link", {
      name: "Tous les environnements de Boutique : 1 de plus",
    });
    await expect.element(all).toHaveTextContent("+1");
    await expect.element(all).toHaveAttribute("href", "/projects/boutique");

    // Its editor, the runs of its Dev, its settings: an icon each, named with the project.
    const ways = [
      ["Éditeur de Boutique", "Éditeur", "/projects/boutique/editor"],
      ["Runs de Dev de Boutique", "Runs de Dev", "/projects/boutique/environments/dev/runs"],
      ["Réglages de Boutique", "Réglages", "/projects/boutique/settings"],
    ] as const;
    for (const [label, title, href] of ways) {
      const link = screen.getByRole("link", { name: label, exact: true });
      // A tooltip of the console, not a native `title`.
      expect(link.element().hasAttribute("title"), label).toBe(false);
      await userEvent.hover(link);
      // A tooltip shows after a moment.
      await expect
        .element(screen.getByText(title, { exact: true }).last(), { timeout: 5000 })
        .toBeVisible();
      await userEvent.unhover(link);
      await expect.element(link).toHaveAttribute("href", href);
      expect(card.contains(link.element()), label).toBe(true);
    }
  });

  it("puts its mark over the edge of its banner", async () => {
    const screen = await renderApp("/");
    await expect.element(screen.getByRole("heading", { name: "Atelier" })).toBeVisible();
    const card = cardOf("Atelier")!;
    const banner = card.firstElementChild!.getBoundingClientRect();
    const mark = card
      .querySelector("[aria-hidden] > svg")!
      .closest("span")!
      .getBoundingClientRect();

    // 72 and 40 px at a text of 16 px: the console sizes in rem.
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(banner.height).toBe(4.5 * rem);
    expect(mark.width).toBe(2.5 * rem);
    // Half over the banner, half under it.
    expect(mark.top).toBeLessThan(banner.bottom);
    expect(mark.bottom).toBeGreaterThan(banner.bottom);
  });

  it("says when an environment is missing, rather than an empty row", async () => {
    const screen = await renderApp("/");

    await expect
      .element(screen.getByText("Aucun environnement : ajoutez-en un sur la page du projet."))
      .toBeVisible();
    // No runs to go to: the editor and the settings only.
    expect(screen.getByRole("link", { name: /^Runs de .* de Atelier$/ }).elements()).toEqual([]);
    await expect
      .element(screen.getByRole("link", { name: "Réglages de Atelier", exact: true }))
      .toBeVisible();
  });

  it("says when each project was last opened, and by whom", async () => {
    const at = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const viewer = signedIn.account;
    worker.use(
      getListProjectsMockHandler({
        projects: [
          { ...boutique, lastOpened: { at, by: { id: viewer.id, name: viewer.name } } },
          { ...atelier, lastOpened: { at, by: { id: DEV, name: "Léa <date/>" } } },
          { ...ecole, lastOpened: { at, by: null } },
          { ...ecole, id: DEV, slug: "cave", name: "Cave", lastOpened: null },
        ],
      }),
    );
    const screen = await renderApp("/");

    await expect.element(screen.getByText("Ouvert il y a 2 heures par vous")).toBeVisible();
    // A name is what was typed, never read as a part of the sentence.
    await expect.element(screen.getByText("Ouvert il y a 2 heures par Léa <date/>")).toBeVisible();
    expect(cardOf("École")?.textContent).toContain("Ouvert il y a 2 heures");
    expect(cardOf("École")?.textContent).not.toContain(" par ");
    expect(cardOf("Cave")?.textContent).toContain("Pas encore ouvert");
  });

  it("tells the tool a project was opened, from any page of it", async () => {
    const opened: string[] = [];
    worker.use(
      getRecordProjectOpenedMockHandler(({ params }) => {
        opened.push(params.projectId as string);
      }),
    );
    const screen = await renderApp("/projects/boutique/settings");
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();

    await expect.poll(() => opened).toEqual([PROJECT]);
  });

  it("keeps when a project was opened, from any page of it", async () => {
    const screen = await renderApp("/projects/boutique/settings");
    await expect.element(screen.getByRole("heading", { level: 1 })).toBeVisible();

    await expect.poll(() => getPreferences().opened[PROJECT]).toBeDefined();
    const opened = Date.parse(getPreferences().opened[PROJECT]!);
    expect(Date.now() - opened).toBeLessThan(10_000);
    // Only this one.
    expect(Object.keys(getPreferences().opened)).toEqual([PROJECT]);

    await screen.router.navigate({ to: "/" });
    await expect.element(screen.getByRole("heading", { name: "Boutique" })).toBeVisible();
  });

  it("says it again after a failure", async () => {
    let tries = 0;
    worker.use(
      http.post("*/projects/:projectId/opened", () => {
        tries += 1;
        return new HttpResponse(null, { status: tries === 1 ? 500 : 204 });
      }),
    );
    const screen = await renderApp("/projects/boutique/settings");
    await expect.poll(() => tries).toBe(1);

    await screen.router.navigate({ to: "/" });
    await expect.element(screen.getByRole("heading", { name: "Boutique" })).toBeVisible();
    await screen.router.navigate({
      to: "/projects/$project/settings",
      params: { project: "boutique" },
    });
    await expect.poll(() => tries).toBe(2);
  });
});

describe("the projects of the home page", () => {
  it("files them by group, those of none last, under a heading with their count", async () => {
    const screen = await renderApp("/");
    await expect.element(screen.getByRole("heading", { name: "Boutique" })).toBeVisible();

    const groups = screen.getByRole("region", { name: /^Groupe / });
    expect(groups.elements().map((group) => group.getAttribute("aria-label"))).toEqual([
      "Groupe Clients",
      "Groupe Interne",
      "Groupe sans groupe",
    ]);
    expect(groups.elements().map((group) => group.querySelector("h2")!.textContent)).toEqual([
      "Clients, 1 projet",
      "Interne, 1 projet",
      "Sans groupe, 1 projet",
    ]);
    expect(cards()).toEqual(["Boutique", "Atelier", "École"]);
  });

  it("draws no group heading when no project has a group", async () => {
    worker.use(getListProjectsMockHandler({ projects: [project] }));
    const screen = await renderApp("/");
    const name = screen.getByRole("heading", { name: "Boutique", exact: true });
    await expect.element(name).toBeVisible();

    expect(name.element().tagName).toBe("H2");
    expect(screen.getByRole("region", { name: /^Groupe / }).elements()).toEqual([]);
    // Nothing to choose a group from.
    expect(screen.getByRole("button", { name: /^Groupe / }).elements()).toEqual([]);
    expect(screen.getByRole("button", { name: /^Tags / }).elements()).toEqual([]);
  });

  it("finds a project by its name, what it is for, a tag or its group, whatever the accents and the case", async () => {
    const screen = await renderApp("/");
    const search = screen.getByRole("searchbox", { name: "Chercher un projet" });
    await expect.element(search).toBeVisible();

    await userEvent.fill(search, "ecole");
    await expect.poll(cards).toEqual(["École"]);
    // In the address: a reload or a link keeps it.
    expect(screen.router.state.location.search).toEqual({ q: "ecole" });

    await userEvent.fill(search, "commandes");
    await expect.poll(cards).toEqual(["Boutique"]);
    await userEvent.fill(search, "INTERNE");
    await expect.poll(cards).toEqual(["Atelier", "École"]);
    // Each word, wherever it is.
    await userEvent.fill(search, "client élèves");
    await expect.poll(cards).toEqual(["École"]);

    await userEvent.fill(search, "");
    await expect.poll(cards).toEqual(["Boutique", "Atelier", "École"]);
    expect(screen.router.state.location.search).toEqual({});
  });

  it("narrows to the projects that have every tag chosen", async () => {
    const screen = await renderApp("/");
    const tags = screen.getByRole("button", { name: "Tags tous" });
    await expect.element(tags).toBeVisible();
    await tags.click();
    // Each tag once, whatever its case.
    expect(
      screen
        .getByRole("menuitemcheckbox")
        .elements()
        .map((item) => item.textContent),
    ).toEqual(["client", "e-commerce", "Interne"]);

    await screen.getByRole("menuitemcheckbox", { name: "client" }).click();
    await expect.poll(cards).toEqual(["Boutique", "École"]);

    await screen.getByRole("menuitemcheckbox", { name: "Interne" }).click();
    await expect.poll(cards).toEqual(["École"]);
    expect(screen.router.state.location.search).toEqual({ tags: ["client", "Interne"] });

    await screen.getByRole("menuitemcheckbox", { name: "client" }).click();
    await expect.poll(cards).toEqual(["Atelier", "École"]);
  });

  it("narrows to a group", async () => {
    const screen = await renderApp("/");
    const group = screen.getByRole("button", { name: "Groupe Tous" });
    await expect.element(group).toBeVisible();

    await pickFacet(group, "Interne");
    await expect.poll(cards).toEqual(["Atelier"]);
    expect(screen.getByRole("region", { name: /^Groupe / }).elements()).toHaveLength(1);

    await pickFacet(screen.getByRole("button", { name: "Groupe Interne" }), "Tous");
    await expect.poll(cards).toEqual(["Boutique", "Atelier", "École"]);
  });

  it("opens with the filters of its address", async () => {
    const screen = await renderApp("/?q=bout&group=Clients");

    await expect.poll(cards).toEqual(["Boutique"]);
    await expect.element(screen.getByRole("searchbox")).toHaveValue("bout");
    await expect.element(screen.getByRole("button", { name: "Groupe Clients" })).toBeVisible();
  });

  it("ignores a group of its address that no project has", async () => {
    const screen = await renderApp("/?group=Disparu");

    await expect.poll(cards).toEqual(["Boutique", "Atelier", "École"]);
    await expect.element(screen.getByRole("button", { name: "Groupe Tous" })).toBeVisible();
  });

  it("says when no project matches, and takes the filters back", async () => {
    const screen = await renderApp("/?tags=%5B%22client%22%5D");
    const search = screen.getByRole("searchbox", { name: "Chercher un projet" });
    await expect.poll(cards).toEqual(["Boutique", "École"]);

    await userEvent.fill(search, "rien de tel");
    await expect.element(screen.getByText(/^Aucun projet ne répond à ces filtres\./)).toBeVisible();
    expect(cards()).toEqual([]);

    await screen.getByRole("button", { name: "Retirer les filtres" }).click();
    await expect.poll(cards).toEqual(["Boutique", "Atelier", "École"]);
    await expect.element(search).toHaveValue("");
    await expect.element(screen.getByRole("button", { name: "Tags tous" })).toBeVisible();
  });
});

describe("the list view (PRJ-1)", () => {
  /** The names of the rows shown, in their order. */
  const rows = () =>
    [...document.querySelectorAll("main :is([role=rowheader], th[scope=row]) > div a")].map(
      (link) => link.textContent,
    );

  it("shows the projects as rows beside the cards, and keeps the choice", async () => {
    const screen = await renderApp("/");
    await expect.poll(cards).toEqual(["Boutique", "Atelier", "École"]);
    await expect
      .element(screen.getByRole("button", { name: "Cartes", exact: true }))
      .toHaveAttribute("aria-pressed", "true");

    await screen.getByRole("button", { name: "Liste", exact: true }).click();
    // Still filed by group, and a row has the same facts: tags, what it is for, its environments.
    await expect.poll(rows).toEqual(["Boutique", "Atelier", "École"]);
    expect(cards()).toEqual([]);
    expect(getPreferences().projectsView).toBe("list");
    await expect.element(screen.getByText(boutique.description)).toBeVisible();
    await expect.element(screen.getByRole("list", { name: "Tags de Boutique" })).toBeVisible();
  });

  it("gives each environment a column of its own, Local left out", async () => {
    setPreferences({ projectsView: "list" });
    const screen = await renderApp("/", { keepPreferences: true });
    await expect.poll(rows).toHaveLength(3);

    const table = screen.getByRole("table", { name: "Projets" });
    expect(
      table
        .getByRole("columnheader")
        .elements()
        .map((head) => head.textContent),
    ).toEqual(["Projet", "Production", "Dev", "Staging", "Recette", "Ouvert", "Raccourcis"]);
    // Each state is a link to its dashboard, which says it in a word, then its whole sentence.
    const state = table.getByRole("link", { name: /^Dev.*échecs.*3 échoués en 24 h/ });
    await expect.element(state).toBeVisible();
    await expect.element(state).toHaveAttribute("href", "/projects/boutique/environments/dev");
    // The list has no line to create a project: the button by the search does.
    expect(screen.getByRole("link", { name: "Créer un projet" }).elements()).toEqual([]);
  });

  it("keeps its columns when a search leaves one project", async () => {
    setPreferences({ projectsView: "list" });
    const screen = await renderApp("/?q=ecole", { keepPreferences: true });
    await expect.poll(rows).toEqual(["École"]);

    expect(screen.getByRole("columnheader").elements()).toHaveLength(7);
  });

  it("opens in the list once chosen, and goes back to the cards", async () => {
    setPreferences({ projectsView: "list" });
    const screen = await renderApp("/", { keepPreferences: true });
    await expect.poll(rows).toEqual(["Boutique", "Atelier", "École"]);

    await screen.getByRole("button", { name: "Cartes", exact: true }).click();
    await expect.poll(cards).toEqual(["Boutique", "Atelier", "École"]);
    expect(getPreferences().projectsView).toBe("cards");
  });

  it("narrows the rows as it narrows the cards", async () => {
    setPreferences({ projectsView: "list" });
    const screen = await renderApp("/", { keepPreferences: true });
    await expect.poll(rows).toHaveLength(3);

    await userEvent.fill(screen.getByRole("searchbox", { name: "Chercher un projet" }), "ecole");
    await expect.poll(rows).toEqual(["École"]);
  });
});

describe("the new project", () => {
  it("is offered right of the search, and as the last card of the list", async () => {
    const screen = await renderApp("/");
    const search = screen.getByRole("searchbox", { name: "Chercher un projet" });
    await expect.element(search).toBeVisible();

    // One button, on the line of the search, at its right: none in the header of the page.
    const button = screen.getByRole("link", { name: "Nouveau projet" });
    expect(button.elements()).toHaveLength(1);
    expect(button.element().closest("header")).toBeNull();
    const box = button.element().getBoundingClientRect();
    const field = search.element().getBoundingClientRect();
    expect(box.left).toBeGreaterThan(field.right);
    expect(box.top + box.height / 2).toBeCloseTo(field.top + field.height / 2, -1);
    await expect.element(button).toHaveAttribute("href", "/projects/new");

    // Filed by group: the card closes the last of them, after the projects of no group.
    const last = screen.getByRole("region", { name: "Groupe sans groupe" }).getByRole("listitem");
    const place = last.elements().at(-1)!;
    expect(place.querySelector("a")?.textContent).toBe("Créer un projet");
    expect(place.querySelector("a")?.getAttribute("href")).toBe("/projects/new");
    expect(cards()).toEqual(["Boutique", "Atelier", "École"]);
  });

  describe("for someone who is not an admin", () => {
    const member = { ...signedIn, account: { ...signedIn.account, role: "developer" } };

    it("is offered nowhere on the home page, in cards or in a list, nor in the sidebar", async () => {
      worker.use(http.get("*/session", () => HttpResponse.json(member)));
      const screen = await renderApp("/");
      await expect.element(screen.getByRole("heading", { name: "Boutique" })).toBeVisible();
      const offers = () =>
        [...document.querySelectorAll("a[href='/projects/new']")].map((link) => link.textContent);
      expect(offers()).toEqual([]);
      await screen.getByRole("button", { name: /Projet, choisir|Choisir un projet/ }).click();
      await expect
        .element(screen.getByRole("menuitem", { name: "Tous les projets" }))
        .toBeVisible();
      expect(offers()).toEqual([]);
      await userEvent.keyboard("{Escape}");
      await screen.getByText("Liste", { exact: true }).click();
      await expect.element(screen.getByText("Boutique").first()).toBeVisible();
      expect(offers()).toEqual([]);
    });

    it("says who to ask when no project was given", async () => {
      worker.use(
        http.get("*/session", () => HttpResponse.json(member)),
        getListProjectsMockHandler({ projects: [] }),
      );
      const screen = await renderApp("/");
      await expect
        .element(screen.getByRole("heading", { name: "Aucun projet pour l'instant" }))
        .toBeVisible();
      await expect
        .element(screen.getByText(/^Un administrateur doit vous donner accès/))
        .toBeVisible();
      await expect.element(screen.getByText("Créer un projet")).not.toBeInTheDocument();
    });

    it("has no form at its address", async () => {
      worker.use(http.get("*/session", () => HttpResponse.json(member)));
      const screen = await renderApp("/projects/new");
      await expect
        .element(screen.getByText("Seul un administrateur peut créer un projet."))
        .toBeVisible();
      await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
    });
  });
});

describe("the state of the environments on a long home page", () => {
  const manyProjects = (): Project[] =>
    Array.from({ length: 60 }, (_, index) => ({
      ...project,
      id: `0198f0b2-0000-7000-8000-${String(index + 1000).padStart(12, "0")}`,
      slug: `projet-${index}`,
      name: `Projet ${String(index).padStart(2, "0")}`,
    }));

  // The list view hands its ref through a tooltip trigger: a ref lost there would leave the
  // rows unread for ever.
  it("reads the rows of the list on screen only, and the others once they scroll in", async () => {
    setPreferences({ projectsView: "list" });
    const many = manyProjects();
    const asked = new Set<string>();
    worker.use(
      getListProjectsMockHandler({ projects: many }),
      http.get("*/projects/:projectId/environments/:environmentId/health", ({ params }) => {
        asked.add(String(params.projectId));
        return HttpResponse.json(healthFrom(up));
      }),
    );
    await renderApp("/");
    await expect.poll(() => asked.size).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(asked.has(many.at(-1)!.id)).toBe(false);
    // Not asked is not "checking": nothing is announced of a row nobody reads yet.
    const links = [...document.querySelectorAll(`a[href*="${many.at(-1)!.slug}"]`)];
    expect(links.map((link) => link.textContent).join(" ")).not.toContain("Vérification");
    links[0]!.scrollIntoView();
    await expect.poll(() => asked.has(many.at(-1)!.id)).toBe(true);
  });

  // 200 projects made 800 reads at the opening (audit of 27 Dec, finding 1): only what is on
  // screen, or close, is read, and what scrolls in is read then.
  it("reads the state of the cards on screen only, and of the others once they scroll in", async () => {
    const many = manyProjects();
    const asked = new Set<string>();
    worker.use(
      getListProjectsMockHandler({ projects: many }),
      http.get("*/projects/:projectId/environments/:environmentId/health", ({ params }) => {
        asked.add(String(params.projectId));
        return HttpResponse.json(healthFrom(up));
      }),
    );
    const screen = await renderApp("/");
    await expect.poll(() => asked.size).toBeGreaterThan(0);
    // Past the first screens: nothing asked yet for the last cards.
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(asked.size).toBeLessThan(many.length / 2);
    expect(asked.has(many.at(-1)!.id)).toBe(false);
    const last = screen.getByRole("list", { name: "Environnements de Projet 59" });
    // Not asked is not "checking": the pill says its name only, for the eye and for a reader.
    expect(last.element().textContent).not.toContain("Vérification");
    expect(last.element().querySelector(".motion-safe\\:animate-turn")).toBeNull();
    last.element().scrollIntoView();
    await expect.poll(() => asked.has(many.at(-1)!.id)).toBe(true);
  });
});
