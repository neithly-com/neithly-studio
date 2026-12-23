import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Repository } from "#src/api/generated/api.schemas";
import { setPreferences } from "#src/lib/preferences";
import { linkedRepository, MAIN_API, project } from "#src/test-fixtures";
import { mockApi, openProblems, renderApp } from "#src/testing";

// What the flowchart warns of before anything runs (G24, G25, G29), the application an HTTP call
// reaches and how often it is tried (G26), and a step deleted with « Annuler » (G31).

const HEAD = "4e1f0c2d3b5a69788796a5b4c3d2e1f001234567";
const PATH = "apps/api/src/parcels/track.workflow.ts";

const TRACK = `import { Inject } from "@nestjs/common";
import { type Db, parcelsTable } from "@repo/db";
import { Step } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";
import { z } from "zod";

import { Workflow } from "#src/workflows/workflow.decorator";
import { WORKFLOW_DB } from "#src/workflows/workflows.module";

@Workflow({ slug: "track", trigger: { type: "manual" }, input: z.object({ parcel_id: z.uuid() }) })
export class TrackWorkflow {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: { parcel_id: string }) {
    const sent = false;
    await this.readParcel();
    while (!sent) {
      await this.askCarrier();
    }
  }

  @Step()
  async readParcel() {
    const [row] = await this.db.select().from(parcelsTable).limit(1);
    return row;
  }

  @Step()
  async askCarrier() {
    return httpRequest({ method: "GET", url: "https://" });
  }
}
`;

const repository: Repository = linkedRepository;
/** The code as the editor last gave it to the formatter. */
let text: string;

beforeEach(() => {
  text = TRACK;
  setPreferences({ editorView: "organigram" });
});

const worker = mockApi(
  getListProjectsMockHandler({
    projects: [
      {
        ...project,
        applications: [
          ...project.applications,
          { ...project.applications[0]!, id: `${MAIN_API}b`, slug: "billing", name: "Facturation" },
        ],
      },
    ],
  }),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
  http.put("*/projects/:projectId/repository/drafts", async ({ request }) => {
    const body = (await request.json()) as { path: string; content: string };
    return HttpResponse.json({
      branch: "main",
      path: body.path,
      content: body.content,
      base: HEAD,
      baseSha: "a".repeat(40),
      updatedAt: "2026-12-15T10:00:00.000Z",
    });
  }),
  http.post("*/projects/:projectId/repository/format", async ({ request }) => {
    const { content } = (await request.json()) as { content: string };
    text = content;
    return HttpResponse.json({ content });
  }),
  http.get("*/projects/:projectId/repository/index", () =>
    HttpResponse.json({
      branch: "main",
      head: HEAD,
      truncated: false,
      problems: [],
      elements: [],
    }),
  ),
  http.get("*/projects/:projectId/repository/tree", ({ request }) =>
    HttpResponse.json({
      branch: "main",
      path: new URL(request.url).searchParams.get("path") ?? "",
      entries: [],
    }),
  ),
  http.get("*/projects/:projectId/repository/file", () =>
    HttpResponse.json({
      branch: "main",
      path: PATH,
      sha: "a".repeat(40),
      commit: HEAD,
      size: TRACK.length,
      encoding: "utf-8",
      content: TRACK,
    }),
  ),
);

const open = async () => {
  const screen = await renderApp(`/projects/boutique/editor?path=${PATH}`, {
    keepPreferences: true,
  });
  const organigram = screen.getByRole("group", { name: "Organigramme de track" });
  await expect.element(organigram).toBeVisible();
  return { screen, organigram };
};

describe("the warnings of the flowchart", () => {
  it("marks the read of any row, the loop that never ends and the call with no address", async () => {
    const { organigram } = await open();

    await expect
      .element(
        organigram.getByRole("button", {
          name: /readParcel.*Avertissement : Aucune condition/,
        }),
      )
      .toBeVisible();
    // The loop's mark is beside its condition, not in the name of a button.
    await expect
      .element(organigram.getByRole("img", { name: /cette boucle ne s'arrête jamais/ }))
      .toBeVisible();
    await expect
      .element(organigram.getByRole("button", { name: /askCarrier.*Avertissement : .*adresse/ }))
      .toBeVisible();
  });
});

describe("the list of errors and warnings", () => {
  it("counts them in the top bar, and goes to the part of the one chosen", async () => {
    const { screen } = await open();
    await screen.getByRole("button", { name: /^Alertes et erreurs : .*3 alertes$/ }).click();
    const list = screen.getByRole("dialog", { name: "Alertes et erreurs" });
    await expect.element(list.getByText("Toute la branche main", { exact: false })).toBeVisible();

    // Each file folds and opens again.
    const file = list.getByRole("button", { name: /· ouvert/ });
    const row = list.getByRole("button", { name: /askCarrier.*adresse/ });
    await file.click();
    await expect.element(file).toHaveAttribute("aria-expanded", "false");
    await expect.element(row).not.toBeInTheDocument();
    await file.click();

    await row.click();
    await expect.element(list).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("complementary", { name: "askCarrier · Appel HTTP" }))
      .toBeVisible();
  });
});

describe("the disk of the server, in the editor", () => {
  it("counts the almost full disk with the warnings of the branch, listed first", async () => {
    worker.use(
      http.get("*/tool/disk", () => HttpResponse.json({ level: "low", free: 1.8e9, total: 40e9 })),
    );
    const { screen } = await open();

    const dialog = await openProblems(screen);

    await expect.element(dialog.getByRole("region", { name: "Serveur" })).toBeVisible();
    // One counter in the bar: that of the editor, not a second one for the disk.
    await expect
      .element(screen.getByRole("button", { name: /presque plein/ }))
      .not.toBeInTheDocument();
  });
});

describe("the list, over several files", () => {
  const OTHER = "apps/api/src/parcels/ship.workflow.ts";
  const SHIP = `import { emit, Step } from "@repo/workflow";

import { Workflow } from "#src/workflows/workflow.decorator";

@Workflow({ slug: "ship", trigger: { type: "manual" } })
export class ShipWorkflow {
  async run() {
    await this.tell();
  }

  @Step()
  async tell() {
    await emit("parcel.sent", {});
  }
}
`;

  it("lists a draft not open, goes to it and mends it from there", async () => {
    const saved: string[] = [];
    worker.use(
      http.get("*/projects/:projectId/repository/drafts", () =>
        HttpResponse.json({
          branch: "main",
          head: HEAD,
          drafts: [
            {
              path: OTHER,
              kind: "added",
              encoding: "utf-8",
              base: HEAD,
              baseSha: null,
              updatedAt: "2026-12-14T10:00:00.000Z",
              savedBy: null,
              stale: false,
              conflicted: false,
            },
          ],
        }),
      ),
      http.get("*/projects/:projectId/repository/drafts/file", () =>
        HttpResponse.json({
          branch: "main",
          path: OTHER,
          kind: "added",
          encoding: "utf-8",
          content: saved.at(-1) ?? SHIP,
          base: HEAD,
          baseSha: null,
          updatedAt: "2026-12-14T10:00:00.000Z",
        }),
      ),
      http.put("*/projects/:projectId/repository/drafts", async ({ request }) => {
        const body = (await request.json()) as { path: string; content: string };
        saved.push(body.content);
        return HttpResponse.json({ ...body, branch: "main", base: HEAD, baseSha: null });
      }),
    );
    const { screen } = await open();
    const list = await openProblems(screen);
    const other = list.getByRole("region", { name: OTHER });
    await expect.element(other.getByText(/parcel\.sent/)).toBeVisible();

    await other.getByRole("button", { name: "Ajouter à emits" }).click();

    await expect.poll(() => saved.at(-1), { timeout: 10_000 }).toContain('emits: ["parcel.sent"]');
  });
});

describe("an HTTP call", () => {
  it("names an application of the project, and is tried again as chosen", async () => {
    const { screen, organigram } = await open();
    await organigram.getByRole("button", { name: /askCarrier/ }).click();
    const drawer = screen.getByRole("complementary", { name: "askCarrier · Appel HTTP" });

    await drawer.getByRole("combobox", { name: "Application" }).click();
    await screen.getByRole("option", { name: /Facturation/ }).click();
    await expect.poll(() => text).toContain('url: `${appUrl("billing")}');
    expect(text).toContain('import { appUrl } from "#src/apps/apps";');

    await drawer.getByRole("combobox", { name: "Nouvel essai" }).click();
    await screen.getByRole("option", { name: "3 essais" }).click();
    await expect.poll(() => text).toContain("@Step({ attempts: 3 })");
  });
});

describe("a step deleted", () => {
  it("leaves the code as it is when it changed since, and says so", async () => {
    const { screen, organigram } = await open();
    await organigram.getByRole("button", { name: /^readParcel/ }).click({ button: "right" });
    await screen.getByRole("menuitem", { name: "Supprimer" }).click();
    await expect.poll(() => text).not.toContain("readParcel");

    await organigram.getByRole("button", { name: /askCarrier/ }).click();
    const drawer = screen.getByRole("complementary", { name: "askCarrier · Appel HTTP" });
    await drawer.getByRole("combobox", { name: "Nouvel essai" }).click();
    await screen.getByRole("option", { name: "3 essais" }).click();
    await expect.poll(() => text).toContain("attempts: 3");

    await screen.getByRole("button", { name: "Annuler", exact: true }).click();
    await expect.element(screen.getByText(/^Le code a changé depuis/)).toBeVisible();
    expect(text).toContain("attempts: 3");
    expect(text).not.toContain("readParcel");
  });

  it("is gone at once, and comes back with « Annuler »", async () => {
    const { screen, organigram } = await open();
    await organigram.getByRole("button", { name: /^readParcel/ }).click({ button: "right" });
    await screen.getByRole("menuitem", { name: "Supprimer" }).click();

    await expect.element(screen.getByText("Étape readParcel supprimée")).toBeVisible();
    await expect.poll(() => text).not.toContain("readParcel");
    await screen.getByRole("button", { name: "Annuler", exact: true }).click();
    await expect
      .element(organigram.getByRole("button", { name: /^readParcel Lire/ }))
      .toBeVisible();
  });
});
