// The commits pushed to the remote from outside the tool, beside the select of branch (H14).
import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { RepositoryRemoteState } from "#src/api/generated/api.schemas";
import { linkedRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";

let remoteState: () => Response | Promise<Response>;
let fetched = 0;
let treeReads = 0;
let fetchedState: () => Response | Promise<Response>;

const checkedAt = "2026-12-23T12:00:00.000Z";
const connected =
  (branches: RepositoryRemoteState["branches"], kept: RepositoryRemoteState["kept"] = []) =>
  () =>
    HttpResponse.json({
      state: "connected",
      checkedAt,
      branches,
      kept,
    } satisfies RepositoryRemoteState);

const KEPT = {
  branch: "main",
  head: "f".repeat(40),
  commits: 2,
  keptAt: "2026-12-23T12:01:00.000Z",
};
let recovered: string[] = [];

const repository = {
  ...linkedRepository,
  workspace: {
    defaultBranch: "main",
    branches: ["main", "dev"].map((name) => ({ name, head: HEAD })),
  },
};

const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/repository/remote-state", () => remoteState()),
  http.post("*/projects/:projectId/repository/kept-histories", async ({ request }) => {
    const { head } = (await request.json()) as { head: string };
    recovered.push(head);
    remoteState = connected([]);
    return HttpResponse.json(
      { name: "recovered/main-fffffff", head, pushed: true },
      { status: 201 },
    );
  }),
  http.post("*/projects/:projectId/repository/fetch", () => {
    fetched += 1;
    remoteState = fetchedState;
    return HttpResponse.json(repository);
  }),
  http.get("*/projects/:projectId/repository/drafts", ({ request }) =>
    HttpResponse.json({
      branch: new URL(request.url).searchParams.get("branch"),
      head: HEAD,
      drafts: [],
    }),
  ),
  http.get("*/projects/:projectId/repository/tree", ({ request }) => {
    treeReads += 1;
    return HttpResponse.json({
      branch: new URL(request.url).searchParams.get("branch"),
      path: "",
      entries: [],
    });
  }),
);

describe("the commits the remote has that the branch does not", () => {
  beforeEach(() => {
    fetched = 0;
    treeReads = 0;
    recovered = [];
    fetchedState = connected([]);
    worker.resetHandlers();
  });

  it("shows their count to the right of the select of branch, and fetches them when pressed", async () => {
    remoteState = connected([{ name: "main", ahead: 2, lost: 0 }]);
    const screen = await renderApp("/projects/boutique/editor");

    const badge = screen.getByRole("button", { name: "2 sur le distant" });
    await expect.element(badge).toBeVisible();
    await expect.poll(() => treeReads).toBeGreaterThan(0);
    const readBefore = treeReads;
    await badge.click();
    await expect.poll(() => fetched).toBe(1);
    // The files are read again: the tree must not show what the fetch took.
    await expect.poll(() => treeReads).toBeGreaterThan(readBefore);
    // Fetched: nothing is ahead any more.
    await expect
      .element(screen.getByRole("button", { name: /sur le distant/ }))
      .not.toBeInTheDocument();
  });

  it("says in red that the remote rewrote the history, before anything is dropped, and keeps what a fetch replaced", async () => {
    remoteState = connected([{ name: "main", ahead: 1, lost: 2 }]);
    fetchedState = connected([], [KEPT]);
    const screen = await renderApp("/projects/boutique/editor");

    // Not « 1 sur le distant »: this one is not a push that went forward.
    expect(screen.getByRole("button", { name: /sur le distant/ }).elements()).toEqual([]);
    await screen.getByRole("button", { name: "Historique réécrit" }).click();
    await expect.element(screen.getByText("Historique réécrit sur le distant")).toBeVisible();
    // Nothing moves until the choice is made.
    expect(fetched).toBe(0);
    await screen.getByRole("button", { name: "Récupérer et les garder" }).click();
    await expect.poll(() => fetched).toBe(1);

    // The history is kept, said at once, and brought back as a branch in one press.
    await expect.element(screen.getByText("2 commits gardés", { exact: false })).toBeVisible();
    await screen.getByRole("button", { name: "Remettre en branche" }).click();
    await expect.poll(() => recovered).toEqual([KEPT.head]);
    await expect
      .element(screen.getByText("recovered/main-fffffff", { exact: false }))
      .toBeVisible();
  });

  it("says in the header, off the editor, what the remote has or that it does not answer", async () => {
    remoteState = connected([{ name: "main", ahead: 3, lost: 0 }]);
    let screen = await renderApp("/projects/boutique");
    // A row of « Activité », which counts on it in amber.
    await screen.getByRole("button", { name: "Activité · 1" }).click();
    await expect.element(screen.getByRole("button", { name: /^3 sur le distant/ })).toBeVisible();
    await screen.unmount();

    remoteState = () =>
      HttpResponse.json({ state: "unreachable", checkedAt, branches: [], kept: [] });
    screen = await renderApp("/projects/boutique");
    await screen.getByRole("button", { name: "Activité · 1" }).click();
    await expect.element(screen.getByRole("link", { name: /^Distant injoignable/ })).toBeVisible();
  });

  it("says nothing of another branch, and nothing when the remote does not answer or is none", async () => {
    remoteState = connected([{ name: "dev", ahead: 3, lost: 0 }]);
    let screen = await renderApp("/projects/boutique/editor");
    await expect.element(screen.getByRole("button", { name: "Branche : main" })).toBeVisible();
    expect(screen.getByRole("button", { name: /sur le distant/ }).elements()).toEqual([]);
    await screen.unmount();

    remoteState = () =>
      HttpResponse.json({ state: "unreachable", checkedAt, branches: [], kept: [] });
    screen = await renderApp("/projects/boutique/editor");
    await expect.element(screen.getByRole("button", { name: "Branche : main" })).toBeVisible();
    expect(screen.getByRole("button", { name: /sur le distant/ }).elements()).toEqual([]);
  });

  it("does not fail the editor when the reading itself fails", async () => {
    remoteState = () => HttpResponse.json({ statusCode: 503 }, { status: 503 });
    const screen = await renderApp("/projects/boutique/editor");
    await expect.element(screen.getByRole("button", { name: "Branche : main" })).toBeVisible();
    expect(screen.getByRole("button", { name: /sur le distant/ }).elements()).toEqual([]);
  });
});
