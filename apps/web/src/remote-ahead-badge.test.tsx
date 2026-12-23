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

const checkedAt = "2026-12-23T12:00:00.000Z";
const connected = (branches: RepositoryRemoteState["branches"]) => () =>
  HttpResponse.json({
    state: "connected",
    checkedAt,
    branches,
    kept: [],
  } satisfies RepositoryRemoteState);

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
  http.post("*/projects/:projectId/repository/fetch", () => {
    fetched += 1;
    remoteState = connected([]);
    return HttpResponse.json(repository);
  }),
  http.get("*/projects/:projectId/repository/drafts", ({ request }) =>
    HttpResponse.json({
      branch: new URL(request.url).searchParams.get("branch"),
      head: HEAD,
      drafts: [],
    }),
  ),
  http.get("*/projects/:projectId/repository/tree", ({ request }) =>
    HttpResponse.json({
      branch: new URL(request.url).searchParams.get("branch"),
      path: "",
      entries: [],
    }),
  ),
);

describe("the commits the remote has that the branch does not", () => {
  beforeEach(() => {
    fetched = 0;
    worker.resetHandlers();
  });

  it("shows their count to the right of the select of branch, and fetches them when pressed", async () => {
    remoteState = connected([{ name: "main", ahead: 2, lost: 0 }]);
    const screen = await renderApp("/projects/boutique/editor");

    const badge = screen.getByRole("button", { name: "2 sur le distant" });
    await expect.element(badge).toBeVisible();
    await badge.click();
    await expect.poll(() => fetched).toBe(1);
    // Fetched: nothing is ahead any more.
    await expect
      .element(screen.getByRole("button", { name: /sur le distant/ }))
      .not.toBeInTheDocument();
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
