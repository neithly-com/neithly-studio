import "./styles.css";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import {
  getListEnvironmentWorkflowsMockHandler,
  getListProjectsMockHandler,
  getReadEnvironmentPlanMockHandler,
} from "#src/api/generated/api.msw";
import type { EnvironmentPlan, Project } from "#src/api/generated/api.schemas";
import { POLL_MS } from "#src/lib/polling";
import { health, LOCAL, MAIN_API, project, workflows } from "#src/test-fixtures";
import { mockApi, pickFacet, pollingClock, renderApp } from "#src/testing";

const SHIPPING = "0198f0b2-0000-7000-8000-0000000000c9";

/** Boutique: its API and Expéditions, both in Local. */
const boutique: Project = {
  ...project,
  applications: [
    ...project.applications,
    {
      id: SHIPPING,
      slug: "shipping",
      name: "Expéditions",
      type: "api",
      group: null,
      missingSince: null,
      upcoming: false,
    },
  ],
  environments: project.environments.map((environment) =>
    environment.id === LOCAL
      ? {
          ...environment,
          deployments: [
            ...environment.deployments,
            {
              applicationId: SHIPPING,
              url: "http://localhost:3001",
              connected: true,
              keySetAt: null,
            },
          ],
        }
      : environment,
  ),
};

type Workflow = NonNullable<EnvironmentPlan["applications"][number]["plan"]>["workflows"][number];

const workflow = (
  slug: string,
  name: string,
  trigger: Workflow["versions"][number]["trigger"],
  emits: string[] = [],
  waits: string[] = [],
): Workflow => ({
  slug,
  name,
  version: 1,
  inRequest: false,
  versions: [{ version: 1, trigger, emits, waits }],
});

/**
 * An order paid in the API wakes ship-order in Expéditions; a cancelled one, paid or not,
 * refund-order; a delivery, told from outside, invoice-order.
 */
const plan: EnvironmentPlan = {
  applications: [
    {
      applicationId: MAIN_API,
      source: "live",
      readAt: "2026-11-12T09:00:00.000Z",
      plan: {
        id: "api",
        port: 3000,
        serves: { root: true, modules: ["orders"] },
        workflows: [
          workflow(
            "pay-order",
            "Payer une commande",
            { type: "http", method: "POST", path: "/orders/{id}/pay" },
            ["order.paid", "order.cancelled"],
          ),
          workflow(
            "cancel-order",
            "Annuler une commande",
            { type: "http", method: "POST", path: "/orders/{id}/cancel" },
            ["order.cancelled"],
          ),
          workflow("refund-order", "Rembourser", { type: "event", event: "order.cancelled" }),
          workflow("invoice-order", "Facturer", { type: "event", event: "order.delivered" }),
        ],
        events: [{ name: "order.paid", label: "Une commande est payée" }],
      },
    },
    {
      applicationId: SHIPPING,
      source: "live",
      readAt: "2026-11-12T09:00:00.000Z",
      plan: {
        id: "shipping",
        port: 3001,
        serves: { root: false, modules: ["orders/shipping"] },
        workflows: [
          workflow(
            "ship-order",
            "Expédier la commande",
            { type: "event", event: "order.paid" },
            ["order.shipped"],
            ["order.delivered"],
          ),
        ],
        events: [],
      },
    },
  ],
};

const worker = mockApi(
  getListProjectsMockHandler({ projects: [boutique] }),
  getReadEnvironmentPlanMockHandler(plan),
  getListEnvironmentWorkflowsMockHandler(workflows),
);

/** The Flux, as its graph by default; its chains, the view these tests are about. */
const page = "/projects/boutique/environments/local/flux";
const flux = `${page}?view=chains`;
const chosen = (key: string) => `${flux}&sel=${encodeURIComponent(key)}`;

describe("the Flux of an environment", () => {
  it("draws the chains of each API, from what starts them to the last event", async () => {
    const screen = await renderApp(flux);

    await expect.element(screen.getByText("3 chaînes · 5 workflows · 4 événements")).toBeVisible();
    const main = screen.getByRole("region", { name: /^API principale/ });
    await expect
      .element(main.getByRole("button", { name: "API principale 3 chaînes" }))
      .toHaveAttribute("aria-expanded", "true");
    // The first chain: the others follow it, and its branches are lists in it.
    const pay = main.getByRole("listitem").first();
    await expect
      .element(pay.getByRole("button", { name: "Replier la chaîne POST /orders/{id}/pay" }))
      .toBeVisible();
    // The route, its workflow, the event it emits, the workflow that event starts in Expéditions.
    await expect.element(pay.getByText("/orders/{id}/pay", { exact: true })).toBeVisible();
    await expect.element(pay.getByRole("button", { name: /^Payer une commande/ })).toBeVisible();
    await expect.element(pay.getByText("dans Expéditions")).toBeVisible();
    await expect.element(pay.getByRole("button", { name: /^Expédier la commande/ })).toBeVisible();
    await expect.element(pay.getByText("attend")).toBeVisible();
    // An event that nothing here emits begins a chain of its own.
    await expect
      .element(
        main.getByRole("button", { name: "Replier la chaîne order.delivered de l'extérieur" }),
      )
      .toBeVisible();
  });

  // `facture.validee` ended its chain in a dashed frame, « un événement que personne n'écoute »,
  // though facturer-un-chantier waits for it: the two chains were drawn apart, with nothing between
  // them (test of 2026-12-13, J39).
  it("shows the name and the slug of each card whole, and joins a branch to its card (#539)", async () => {
    const screen = await renderApp(flux);
    const card = screen.getByRole("button", { name: /^Expédier la commande/ });
    await expect.element(card).toBeVisible();
    for (const text of card.element().querySelectorAll("span")) {
      expect(text.scrollWidth, text.textContent ?? "").toBeLessThanOrEqual(text.clientWidth + 1);
    }

    // pay-order branches to order.cancelled under ship-order's own branch: its line starts at
    // its card, not below the main line.
    const payOrder = screen.getByRole("button", { name: /^Payer une commande/ }).element();
    const line = payOrder.closest("div.relative")!.nextElementSibling as HTMLElement;
    expect(line.getBoundingClientRect().top).toBeCloseTo(
      payOrder.getBoundingClientRect().bottom,
      0,
    );
    expect(line.getBoundingClientRect().height).toBeGreaterThan(0);
  });

  it("says the wait an event emitted unblocks, and who emits the event a wait is for (J39)", async () => {
    worker.use(
      getReadEnvironmentPlanMockHandler({
        applications: [
          {
            ...plan.applications[0]!,
            plan: {
              ...plan.applications[0]!.plan!,
              workflows: [
                workflow(
                  "finish-site",
                  "Terminer un chantier",
                  { type: "http", method: "POST", path: "/sites/{id}/finish" },
                  ["site.finished"],
                ),
                workflow(
                  "bill-site",
                  "Facturer un chantier",
                  { type: "event", event: "site.finished" },
                  [],
                  ["invoice.validated"],
                ),
                workflow(
                  "validate-invoice",
                  "Valider une facture",
                  { type: "http", method: "POST", path: "/invoices/{id}/validate" },
                  ["invoice.validated"],
                ),
              ],
              events: [],
            },
          },
        ],
      }),
    );
    const screen = await renderApp(flux);
    const main = screen.getByRole("region", { name: /^API principale/ });
    const validate = main.getByRole("listitem").filter({ hasText: "/invoices/{id}/validate" });
    const unblocks = validate.getByText("débloque Facturer un chantier");
    await expect.element(unblocks).toBeVisible();
    // Someone waits for it: not an event nobody listens to.
    await expect.element(validate.getByText(", que personne n'écoute")).not.toBeInTheDocument();
    const finish = main.getByRole("listitem").filter({ hasText: "/sites/{id}/finish" });
    await expect.element(finish.getByText("émis par Valider une facture")).toBeVisible();
    await expect
      .element(screen.getByText("une attente, ou un événement que personne n'écoute ni n'attend"))
      .toBeVisible();

    await validate.getByRole("button", { name: /^Valider une facture/ }).click();
    const drawer = screen.getByRole("region", { name: "Valider une facture validate-invoice" });
    await expect.element(drawer.getByText("débloque")).toBeVisible();
    await expect
      .element(drawer.getByRole("button", { name: "Facturer un chantier", exact: true }))
      .toBeVisible();
    await expect.element(drawer.getByText("personne n'écoute")).not.toBeInTheDocument();
  });

  it("says where the workflows of an API that begins no chain are", async () => {
    const screen = await renderApp(flux);
    const shipping = screen.getByRole("region", { name: /^Expéditions/ });

    await expect
      .element(shipping.getByRole("button", { name: "Expéditions aucune chaîne ne commence ici" }))
      .toBeVisible();
    await expect
      .element(shipping.getByText(/^Son workflow/))
      .toHaveTextContent(
        "Son workflow, Expédier la commande, est dans la chaîne POST /orders/{id}/pay d'API principale.",
      );
  });

  it("says a workflow two chains start in both, and outlines its other place when pointed at", async () => {
    const screen = await renderApp(flux);
    const refunds = screen.getByRole("button", { name: /^Rembourser/ });
    await expect.poll(() => refunds.elements().length).toBe(2);
    await expect
      .poll(() => screen.getByRole("button", { name: /^Rembourser ×2/ }).elements().length)
      .toBe(2);

    await userEvent.hover(refunds.first());

    await expect.element(refunds.last()).toHaveAttribute("data-lit", "true");
    await userEvent.unhover(refunds.first());
    await expect.element(refunds.last()).not.toHaveAttribute("data-lit");
  });

  it("chooses a workflow: its drawer, its address", async () => {
    const screen = await renderApp(flux);

    await screen.getByRole("button", { name: /^Expédier la commande/ }).click();

    await expect
      .poll(() => screen.router.state.location.search)
      .toEqual({ view: "chains", sel: "wf:shipping/ship-order" });
    const drawer = screen.getByRole("region", { name: "Expédier la commande ship-order" });
    await expect.element(drawer.getByRole("heading")).toHaveFocus();
    await expect
      .element(screen.getByRole("button", { name: /^Expédier la commande/ }))
      .toHaveAttribute("aria-pressed", "true");
    await expect.element(drawer.getByRole("link", { name: "Expéditions" })).toBeVisible();
    await expect.element(drawer.getByText("dans la chaîne POST /orders/{id}/pay")).toBeVisible();
    await expect.element(drawer.getByText("personne n'écoute")).toBeVisible();
    await expect.element(drawer.getByText("vient de l'extérieur")).toBeVisible();
    // Its runs, as the database of Local counts them; disabled there.
    await expect.element(drawer.getByText("5 lancés")).toBeVisible();
    await expect.element(drawer.getByText("1 en cours")).toBeVisible();
    await expect.element(drawer.getByText("0 échec")).toBeVisible();
    await expect.element(drawer.getByText("Suspendu")).toBeVisible();
    await expect
      .element(drawer.getByRole("link", { name: "Ouvrir dans l'éditeur" }))
      .toHaveAttribute("href", "/projects/boutique/editor?workflow=ship-order");
    await expect
      .element(drawer.getByRole("link", { name: "Voir les runs" }))
      .toHaveAttribute("href", "/projects/boutique/environments/local/runs?workflow=ship-order");
    await expect
      .element(drawer.getByRole("link", { name: "Expédier la commande" }))
      .toHaveAttribute("href", "/projects/boutique/environments/local/workflows/ship-order");
  });

  it("goes from the drawer to the workflow that launches the one chosen", async () => {
    const screen = await renderApp(chosen("wf:shipping/ship-order"));
    const drawer = screen.getByRole("region", { name: "Expédier la commande ship-order" });

    await drawer.getByRole("button", { name: "Payer une commande" }).click();

    await expect
      .poll(() => screen.router.state.location.search)
      .toEqual({ view: "chains", sel: "wf:api/pay-order" });
    await expect
      .element(screen.getByRole("region", { name: "Payer une commande pay-order" }))
      .toBeVisible();
  });

  it("closes the drawer with Escape, the focus back on the card", async () => {
    const screen = await renderApp(flux);
    await screen.getByRole("button", { name: /^Payer une commande/ }).click();
    await expect
      .element(screen.getByRole("region", { name: "Payer une commande pay-order" }))
      .toBeVisible();

    await userEvent.keyboard("{Escape}");

    await expect.poll(() => screen.router.state.location.search).toEqual({ view: "chains" });
    await expect.element(screen.getByRole("button", { name: /^Payer une commande/ })).toHaveFocus();
  });

  it("widens the drawer of a workflow by its edge, and keeps that width for the next one", async () => {
    const screen = await renderApp(chosen("wf:shipping/ship-order"));
    const drawer = screen.getByRole("region", { name: /^Expédier la commande/ });
    await expect.element(drawer).toBeVisible();
    const width = () => drawer.element().getBoundingClientRect().width;
    const own = width();

    drawer.getByRole("separator", { name: "Largeur du détail" }).element().focus();
    await userEvent.keyboard("{ArrowLeft}");
    // Within a pixel: the width it starts from is rounded.
    await expect.poll(() => Math.abs(width() - own - 16)).toBeLessThanOrEqual(1);
    await screen.unmount();

    const next = await renderApp(chosen("wf:api/pay-order"), { keepPreferences: true });
    const other = next.getByRole("region", { name: /^Payer une commande/ });
    await expect.element(other).toBeVisible();
    expect(Math.abs(other.element().getBoundingClientRect().width - own - 16)).toBeLessThanOrEqual(
      1,
    );
  });

  it("opens no drawer for an old link to an application, or a workflow no longer there", async () => {
    for (const key of ["app:shipping", "wf:api/gone"]) {
      const screen = await renderApp(chosen(key));
      await expect
        .element(screen.getByRole("button", { name: /^Payer une commande/ }))
        .toBeVisible();
      expect(screen.getByRole("button", { name: "Fermer" }).elements()).toEqual([]);
      await screen.unmount();
    }
  });

  it("opens the detail of an event on a click on its pill, and from a link", async () => {
    const screen = await renderApp(flux);
    await screen
      .getByRole("button", { name: /order\.paid/ })
      .first()
      .click();
    await expect
      .poll(() => screen.router.state.location.search)
      .toEqual({ view: "chains", sel: "event:order.paid" });
    const drawer = screen.getByRole("region", { name: /^order\.paid/ });
    await expect.element(drawer).toBeVisible();
    await expect
      .element(drawer.getByRole("link", { name: "Payer une commande" }))
      .toHaveAttribute("href", "/projects/boutique/environments/local/workflows/pay-order");
    await drawer.getByRole("button", { name: "Fermer" }).click();
    await expect.element(drawer).not.toBeInTheDocument();
    await screen.unmount();

    // The address of an event, as the page of the events and old links give it.
    const linked = await renderApp(chosen("event:order.paid"));
    await expect.element(linked.getByRole("region", { name: /^order\.paid/ })).toBeVisible();
  });

  it("gives the filter of the chains the free width", async () => {
    const screen = await renderApp(flux);
    const filter = screen.getByRole("searchbox", { name: "Filtrer les chaînes" });
    await expect.element(filter).toBeVisible();
    expect(filter.element().getBoundingClientRect().width).toBeGreaterThan(400);
  });

  it("filters the chains by a workflow or an event, says how many are left, and shows all again", async () => {
    const screen = await renderApp(flux);
    const filter = screen.getByRole("searchbox", { name: "Filtrer les chaînes" });

    await filter.fill("refund");

    await expect
      .element(screen.getByRole("status").filter({ hasText: /sur 3/ }))
      .toHaveTextContent("2 chaînes sur 3 · refund-order est dans celles-ci.");
    await expect
      .poll(() => screen.router.state.location.search)
      .toEqual({ view: "chains", q: "refund" });
    expect(
      screen.getByRole("button", { name: /^Replier la chaîne order.delivered/ }).elements(),
    ).toEqual([]);
    await expect
      .element(screen.getByRole("button", { name: "API principale 2 chaînes sur 3" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: /^Rembourser/ }).first())
      .toHaveAttribute("data-lit", "true");
    // Expéditions begins no chain: nothing of it is left.
    expect(screen.getByRole("region", { name: /^Expéditions/ }).elements()).toEqual([]);

    await filter.fill("delivered");
    await expect
      .element(screen.getByRole("status").filter({ hasText: /sur 3/ }))
      .toHaveTextContent("2 chaînes sur 3.");

    await filter.fill("nothing-here");
    await expect
      .element(screen.getByRole("status").filter({ hasText: "Aucune chaîne" }))
      .toBeVisible();

    await filter.fill("");
    await expect.poll(() => screen.router.state.location.search).toEqual({ view: "chains" });
    await expect.element(filter).toHaveValue("");
    await expect
      .element(screen.getByRole("button", { name: "API principale 3 chaînes" }))
      .toBeVisible();
  });

  it("keeps the chains an application's workflows are in, chosen in its list", async () => {
    const screen = await renderApp(flux);

    await pickFacet(screen.getByRole("button", { name: "Application Toutes" }), "Expéditions");

    await expect
      .poll(() => screen.router.state.location.search)
      .toEqual({ view: "chains", app: "shipping" });
    await expect
      .element(screen.getByRole("button", { name: "API principale 1 chaîne sur 3" }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Replier la chaîne POST /orders/{id}/pay" }))
      .toBeVisible();
    expect(
      screen
        .getByRole("button", { name: /^Replier la chaîne POST \/orders\/\{id\}\/cancel/ })
        .elements(),
    ).toEqual([]);
  });

  it("folds a chain, every chain and a group, as this browser keeps it", async () => {
    const screen = await renderApp(flux);

    await screen.getByRole("button", { name: "Replier la chaîne POST /orders/{id}/pay" }).click();

    const unfold = screen.getByRole("button", { name: "Déplier la chaîne POST /orders/{id}/pay" });
    await expect.element(unfold).toHaveAttribute("aria-expanded", "false");
    await expect
      .element(
        screen
          .getByRole("region", { name: /^API principale/ })
          .getByRole("listitem")
          .first(),
      )
      .toHaveTextContent("POST /orders/{id}/pay Payer une commande puis 2 workflows, 3 événements");
    await screen.unmount();

    // Kept in this browser: folded again on the next visit.
    const next = await renderApp(flux, { keepPreferences: true });
    await expect
      .element(next.getByRole("button", { name: "Déplier la chaîne POST /orders/{id}/pay" }))
      .toBeVisible();
    await expect
      .element(next.getByRole("button", { name: "Replier la chaîne POST /orders/{id}/cancel" }))
      .toBeVisible();

    await next.getByRole("button", { name: "Tout replier" }).click();
    await expect
      .poll(() => next.getByRole("button", { name: /^Déplier la chaîne/ }).elements().length)
      .toBe(3);
    await next.getByRole("button", { name: "Tout déplier" }).click();
    await expect
      .poll(() => next.getByRole("button", { name: /^Replier la chaîne/ }).elements().length)
      .toBe(3);

    const group = next.getByRole("button", { name: "API principale 3 chaînes" });
    await group.click();
    await expect.element(group).toHaveAttribute("aria-expanded", "false");
    expect(next.getByRole("button", { name: /^Payer une commande/ }).elements()).toEqual([]);
    // Folding every chain leaves a folded group folded.
    await next.getByRole("button", { name: "Tout replier" }).click();
    await expect.element(next.getByRole("button", { name: "Tout déplier" })).toBeVisible();
    await expect.element(group).toHaveAttribute("aria-expanded", "false");
  });

  it("says an API whose workflows do not read, and one that describes none", async () => {
    worker.use(
      getReadEnvironmentPlanMockHandler({
        applications: [
          { ...plan.applications[0]!, plan: { ...plan.applications[0]!.plan!, workflows: [] } },
          { ...plan.applications[1]!, plan: null },
        ],
      }),
    );
    const screen = await renderApp(flux);

    await expect
      .element(
        screen
          .getByRole("region", { name: /^API principale/ })
          .getByText("Elle ne décrit aucun workflow."),
      )
      .toBeVisible();
    await expect
      .element(
        screen
          .getByRole("region", { name: /^Expéditions/ })
          .getByText(/^Ses workflows ne se lisent pas/),
      )
      .toBeVisible();
    await expect.element(screen.getByText("0 chaîne · 0 workflow · 0 événement")).toBeVisible();
  });

  // An API that did not answer was said to describe no workflow: what the tool kept from an earlier
  // read was shown as it is now (first pass of the staging test of 2026-12-13).
  it("says an API that does not answer is shown as it described itself when last read", async () => {
    worker.use(
      getReadEnvironmentPlanMockHandler({
        applications: [
          {
            ...plan.applications[0]!,
            source: "kept",
            readAt: "2026-11-10T09:00:00.000Z",
            problem: "unreachable",
            plan: { ...plan.applications[0]!.plan!, workflows: [] },
          },
          plan.applications[1]!,
        ],
      }),
    );
    const screen = await renderApp(flux);
    const main = screen.getByRole("region", { name: /^API principale/ });

    await expect
      .element(main.getByText(/^Hors ligne : le flux la montre telle qu'elle s'est décrite/))
      .toBeVisible();
    await expect
      .element(main.getByText("Elle ne décrivait aucun workflow à sa dernière lecture."))
      .toBeVisible();
    await expect.element(main.getByText("Elle ne décrit aucun workflow.")).not.toBeInTheDocument();
    // The other answers: nothing said of it.
    await expect
      .element(screen.getByRole("region", { name: /^Expéditions/ }).getByText(/le flux la montre/))
      .not.toBeInTheDocument();
  });

  it("keeps the Flux when the environment could not be checked again, and says so", async () => {
    let down = false;
    worker.use(
      http.get("*/projects/:projectId/environments/:environmentId/health", () =>
        down
          ? HttpResponse.json({ statusCode: 500, message: "down" }, { status: 500 })
          : HttpResponse.json(health),
      ),
    );
    const clock = pollingClock();
    const screen = await renderApp(flux);
    await expect.element(screen.getByRole("button", { name: /^Payer une commande/ })).toBeVisible();

    down = true;
    const notice = screen
      .getByRole("status")
      .filter({ hasText: "L'état de l'environnement n'a pas pu être relu" });
    await clock.until(() => notice.query(), POLL_MS.environment);

    await expect.element(screen.getByRole("button", { name: /^Payer une commande/ })).toBeVisible();
  });
});

/** The middle of an element on the screen, to say where the graph drew it. */
const centre = (element: Element) => {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, left: box.left };
};

// The chains read one at a time and hid how the workflows of an environment join (PDF of the
// feedback, p. 30): the owner chose mockup A, a graph on a canvas, on 2026-12-21 (#539).
describe("the Flux as a graph (#539)", () => {
  it("draws it by default: each start, workflow and event, from left to right, joined by arrows", async () => {
    const screen = await renderApp(page);

    const canvas = screen.getByRole("group", { name: /^Graphe du flux/ });
    await expect.element(canvas).toBeVisible();
    await expect
      .element(screen.getByRole("group", { name: "Vue" }).getByRole("button", { name: "Graphe" }))
      .toHaveAttribute("aria-pressed", "true");
    const start = canvas.getByRole("button", {
      name: "POST /orders/{id}/pay, lance Payer une commande",
    });
    const pay = canvas.getByRole("button", { name: /^Payer une commande/ });
    const paid = canvas.getByRole("button", { name: "order.paid" });
    const ship = canvas.getByRole("button", { name: /^Expédier la commande/ });
    await expect.element(ship).toBeVisible();
    // A chain reads on one line, from left to right: the route, its workflow, the event, the next.
    const line = [start, pay, paid, ship].map((item) => centre(item.element()));
    for (const [index, point] of line.entries()) {
      if (index > 0) {
        expect(point.left).toBeGreaterThan(line[index - 1]!.left);
        expect(Math.abs(point.y - line[0]!.y)).toBeLessThan(2);
      }
    }
    // An event from outside that a workflow waits for stands just before it, by the event that
    // starts it, so that the dashed line is short.
    const delivered = centre(
      canvas.getByRole("button", { name: "order.delivered de l'extérieur" }).element(),
    );
    expect(Math.abs(delivered.left - line[2]!.left)).toBeLessThan(2);
    // Two routes, three events that start a workflow; four events emitted; one wait unblocked.
    const edges = (kind: string) =>
      canvas.element().querySelectorAll(`[data-edge="${kind}"]`).length;
    expect([edges("starts"), edges("emits"), edges("unblocks")]).toEqual([5, 4, 1]);
    // The wait is said on its line when its workflow is pointed at.
    expect(canvas.getByText("débloque l'attente").elements()).toEqual([]);
    await ship.hover();
    await expect.element(canvas.getByText("débloque l'attente")).toBeVisible();
  });

  it("paints the starts and the events opaque: the dots of the canvas do not show through (R44)", async () => {
    const screen = await renderApp(page);
    const canvas = screen.getByRole("group", { name: /^Graphe du flux/ });
    const start = canvas.getByRole("button", {
      name: "POST /orders/{id}/pay, lance Payer une commande",
    });
    const paid = canvas.getByRole("button", { name: "order.paid" });
    await expect.element(paid).toBeVisible();

    for (const node of [start, paid]) {
      const background = getComputedStyle(node.element()).backgroundColor;
      // A tint such as `bg-muted/40` computes to a colour with an alpha under 1.
      expect(background).not.toMatch(/\/\s*0?\.\d+\)$/);
      expect(background).not.toBe("rgba(0, 0, 0, 0)");
    }
  });

  it("opens the detail of an event, of a workflow, and of the workflow of a start, on a click", async () => {
    const screen = await renderApp(page);
    const canvas = screen.getByRole("group", { name: /^Graphe du flux/ });

    await canvas.getByRole("button", { name: "order.paid" }).click();
    await expect
      .poll(() => screen.router.state.location.search)
      .toEqual({ sel: "event:order.paid" });
    await expect.element(screen.getByRole("region", { name: /^order\.paid/ })).toBeVisible();
    await expect
      .element(canvas.getByRole("button", { name: "order.paid" }))
      .toHaveAttribute("aria-pressed", "true");

    await canvas
      .getByRole("button", { name: "POST /orders/{id}/cancel, lance Annuler une commande" })
      .click();
    await expect
      .poll(() => screen.router.state.location.search)
      .toEqual({ sel: "wf:api/cancel-order" });
    await expect
      .element(screen.getByRole("region", { name: /^Annuler une commande/ }))
      .toBeVisible();
  });

  it("goes to the chains and back, the view kept in the address", async () => {
    const screen = await renderApp(page);
    const views = screen.getByRole("group", { name: "Vue" });

    await views.getByRole("button", { name: "Chaînes" }).click();
    await expect.poll(() => screen.router.state.location.search).toEqual({ view: "chains" });
    await expect.element(screen.getByRole("button", { name: "Tout replier" })).toBeVisible();
    expect(screen.getByRole("group", { name: /^Graphe du flux/ }).elements()).toEqual([]);

    await views.getByRole("button", { name: "Graphe" }).click();
    await expect.poll(() => screen.router.state.location.search).toEqual({});
    await expect.element(screen.getByRole("group", { name: /^Graphe du flux/ })).toBeVisible();
  });

  it("outlines what the filter finds and greys the rest, and greys the other applications", async () => {
    const screen = await renderApp(page);
    const canvas = screen.getByRole("group", { name: /^Graphe du flux/ });
    await expect.element(canvas).toBeVisible();

    await screen.getByRole("searchbox", { name: "Filtrer le graphe" }).fill("refund");
    await expect.element(screen.getByText("1 workflow ou événement correspond.")).toBeVisible();
    await expect
      .element(canvas.getByRole("button", { name: /^Rembourser/ }))
      .not.toHaveClass("opacity-40");
    await expect
      .element(canvas.getByRole("button", { name: /^Payer une commande/ }))
      .toHaveClass("opacity-40");
    await screen.getByRole("searchbox", { name: "Filtrer le graphe" }).fill("");

    await pickFacet(screen.getByRole("button", { name: "Application Toutes" }), "Expéditions");
    await expect
      .element(canvas.getByRole("button", { name: /^Expédier la commande/ }))
      .not.toHaveClass("opacity-40");
    // The event that starts it stays, as the chain it is in; a workflow of the API does not.
    await expect
      .element(canvas.getByRole("button", { name: "order.paid" }))
      .not.toHaveClass("opacity-40");
    await expect
      .element(canvas.getByRole("button", { name: /^Rembourser/ }))
      .toHaveClass("opacity-40");
  });

  it("fits the whole graph in its frame, never under 50 %, and goes back to its top left", async () => {
    const screen = await renderApp(page);
    const canvas = screen.getByRole("group", { name: /^Graphe du flux/ });
    await expect.element(canvas).toBeVisible();
    const box = canvas.element() as HTMLElement;
    // Scrolled away, then fitted: back where the graph starts.
    box.scrollTo({ left: 20, top: 20 });
    await screen.getByRole("button", { name: "Ajuster le graphe à son cadre" }).click();
    await expect.poll(() => [box.scrollLeft, box.scrollTop]).toEqual([0, 0]);
    const zoom = Number.parseInt(screen.getByText(/^\d+ %$/).element().textContent ?? "0", 10);
    expect(zoom).toBeGreaterThanOrEqual(50);
    expect(zoom).toBeLessThanOrEqual(100);
  });

  it("zooms in and out, back to 100 %, by its buttons and its keys", async () => {
    const screen = await renderApp(page);
    const canvas = screen.getByRole("group", { name: /^Graphe du flux/ });
    await expect.element(canvas).toBeVisible();

    // From 100 %, whatever it opened at to show the graph whole.
    await userEvent.click(canvas, { position: { x: 4, y: 4 } });
    await userEvent.keyboard("0");
    await expect.element(screen.getByText("100 %")).toBeVisible();
    await screen.getByRole("button", { name: "Zoomer" }).click();
    await expect.element(screen.getByText("120 %")).toBeVisible();
    await screen.getByRole("button", { name: "Revenir à 100 %" }).click();
    await expect.element(screen.getByText("100 %")).toBeVisible();
    await userEvent.click(canvas, { position: { x: 4, y: 4 } });
    await userEvent.keyboard("-");
    await expect.element(screen.getByText("80 %")).toBeVisible();
  });
});
