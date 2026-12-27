// « Activité », the one button of the header that lists what the tool does and says about a
// project: grey while nothing is wrong, amber for a warning, red for a failure, with the count.
import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { RepositoryRemoteState } from "#src/api/generated/api.schemas";
import { linkedRepository, localRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

let remote: RepositoryRemoteState;
let repository = localRepository;

const checkedAt = "2026-12-23T12:00:00.000Z";
const answer = (
  branches: RepositoryRemoteState["branches"],
  state: RepositoryRemoteState["state"] = "connected",
): RepositoryRemoteState => ({ state, checkedAt, branches, kept: [] });

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/repository/remote-state", () => HttpResponse.json(remote)),
);

beforeEach(() => {
  repository = localRepository;
  remote = answer([]);
});

const button = (screen: Awaited<ReturnType<typeof renderApp>>, name: string | RegExp) =>
  screen.getByRole("button", { name });

describe("the Activity button of the header", () => {
  it("is on the pages of a project, editor or environment, and lists what is only worth knowing without counting it", async () => {
    for (const path of ["/projects/boutique", "/projects/boutique/environments/local"]) {
      const screen = await renderApp(path);
      const activity = button(screen, "Activité");
      await expect.element(activity).toBeVisible();
      await activity.click();
      // No remote: listed, never counted, so the button stays grey and has no number.
      await expect.element(screen.getByRole("group", { name: "Sans dépôt distant" })).toBeVisible();
      expect(activity.element().className).toContain("text-muted-foreground");
      await screen.unmount();
    }
  });

  it("counts a warning in amber: commits pushed to the remote", async () => {
    repository = linkedRepository;
    remote = answer([{ name: "main", ahead: 2, lost: 0 }]);
    const screen = await renderApp("/projects/boutique");

    const activity = button(screen, "Activité · 1");
    await expect.element(activity).toBeVisible();
    expect(activity.element().className).toContain("text-status-waiting");
  });

  it("counts a failure in red: a remote that does not answer", async () => {
    repository = linkedRepository;
    remote = answer([], "unreachable");
    const screen = await renderApp("/projects/boutique");

    const activity = button(screen, "Activité · 1");
    await expect.element(activity).toBeVisible();
    expect(activity.element().className).toContain("text-status-failed");
  });

  it("is on no page that has no project", async () => {
    const screen = await renderApp("/settings");
    await expect
      .element(screen.getByRole("heading", { name: "Préférences", level: 1 }))
      .toBeVisible();
    expect(button(screen, /^Activité/).elements()).toEqual([]);
  });
});
