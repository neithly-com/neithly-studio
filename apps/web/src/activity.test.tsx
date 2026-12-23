import "./styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import { project, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const worker = mockApi(getListProjectsMockHandler({ projects: [project] }));

const GRACE = "00000000-0000-7000-8000-000000000002";
const at = "2026-12-20T00:00:00.000Z";
const event = (id: string, kind: string, person: string, actor: string | null = null) => ({
  id,
  kind,
  email: `${person.toLowerCase()}@example.com`,
  accountName: person,
  avatarUrl: null,
  actorName: actor,
  detail: kind === "role_changed" ? "developer" : null,
  userAgent: kind === "sign_in" ? "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0" : null,
  createdAt: at,
});

/** The log as the API reads it: the queries it received, and a total larger than the page. */
function log(total = 120) {
  const asked: URLSearchParams[] = [];
  worker.use(
    http.get("*/session", () => HttpResponse.json(signedIn)),
    http.get("*/people", () =>
      HttpResponse.json({
        people: [
          { ...signedIn.account, createdAt: at, disabled: false, projectIds: [] },
          {
            id: GRACE,
            email: "grace@example.com",
            name: "Grace Hopper",
            role: "developer",
            avatarUrl: null,
            disabled: false,
            projectIds: [],
            createdAt: at,
          },
        ],
      }),
    ),
    http.get("*/people-security-log", ({ request }) => {
      asked.push(new URL(request.url).searchParams);
      return HttpResponse.json({
        events: [
          event("e-1", "sign_in", "Grace Hopper"),
          event("e-2", "role_changed", "Grace Hopper", "Ada Lovelace"),
        ],
        total,
      });
    }),
  );
  return asked;
}
const lastAsk = (asked: URLSearchParams[]) => Object.fromEntries(asked.at(-1)!.entries());

describe("the activity table of the administration", () => {
  it("shows each event in its columns, and how many there are in all", async () => {
    log();
    const screen = await renderApp("/people?tab=activity");
    const row = screen.getByRole("row").filter({ hasText: "Rôle changé en Développeur" });
    await expect.element(row.getByRole("cell").nth(1)).toMatchTextContent(/Grace Hopper/);
    await expect.element(row.getByRole("cell").nth(3)).toMatchTextContent("Ada Lovelace");
    await expect
      .element(screen.getByRole("row").filter({ hasText: "Connexion" }).getByText("Chrome · Linux"))
      .toBeVisible();
    await expect.element(screen.getByText("1–2 sur 120")).toBeVisible();
  });

  it("asks the server to sort, so that the order is that of the whole log", async () => {
    const asked = log();
    const screen = await renderApp("/people?tab=activity");
    await screen.getByRole("button", { name: "Trier par Personne" }).click();
    await expect.poll(() => lastAsk(asked)).toMatchObject({ sort: "person", direction: "asc" });
    await screen.getByRole("button", { name: "Trier par Personne" }).click();
    await expect.poll(() => lastAsk(asked)).toMatchObject({ sort: "person", direction: "desc" });
    await expect
      .poll(() => screen.router.state.location.search)
      .toMatchObject({ tab: "activity", sort: "person", direction: "desc" });
  });

  it("searches the whole log once the typing pauses", async () => {
    const asked = log();
    const screen = await renderApp("/people?tab=activity");
    await screen.getByRole("searchbox").fill("grace");
    await expect.poll(() => lastAsk(asked)).toMatchObject({ q: "grace" });
    // One request for the pause, not one per key.
    expect(asked.filter((query) => query.get("q") !== null).length).toBe(1);
  });

  it("filters by event, by person and by period, each in the query", async () => {
    const asked = log();
    const screen = await renderApp("/people?tab=activity");
    await screen.getByRole("button", { name: /^Événement / }).click();
    await screen.getByRole("menuitemcheckbox", { name: "Connexion refusée" }).click();
    await expect.poll(() => lastAsk(asked)).toMatchObject({ kind: "sign_in_refused" });
    await userEvent.keyboard("{Escape}");
    await screen.getByRole("button", { name: /^Personne / }).click();
    await screen.getByRole("menuitemcheckbox", { name: "Grace Hopper" }).click();
    await expect.poll(() => lastAsk(asked)).toMatchObject({ account: GRACE });
    await userEvent.keyboard("{Escape}");
    await screen.getByRole("button", { name: /^Période / }).click();
    await screen.getByRole("menuitemradio", { name: "7 jours" }).click();
    await expect
      .poll(() => lastAsk(asked))
      .toMatchObject({ kind: "sign_in_refused", account: GRACE, period: "7d" });
  });

  it("goes from page to page, and back to the first with a new condition", async () => {
    const asked = log();
    const screen = await renderApp("/people?tab=activity");
    await expect.element(screen.getByRole("button", { name: /Plus récents/ })).toBeDisabled();
    await screen.getByRole("button", { name: /Plus anciens/ }).click();
    await expect.poll(() => lastAsk(asked)).toMatchObject({ offset: "50" });
    await screen.getByRole("button", { name: "Trier par Événement" }).click();
    await expect.poll(() => lastAsk(asked)).toMatchObject({ sort: "event", offset: "0" });
  });

  it("goes back to the last page when the address points past the end", async () => {
    const asked = log(120);
    worker.use(
      http.get("*/people-security-log", ({ request }) => {
        const query = new URL(request.url).searchParams;
        asked.push(query);
        return HttpResponse.json({
          events:
            Number(query.get("offset")) >= 120 ? [] : [event("e-1", "sign_in", "Grace Hopper")],
          total: 120,
        });
      }),
    );
    await renderApp("/people?tab=activity&offset=500");
    await expect.poll(() => lastAsk(asked)).toMatchObject({ offset: "100" });
  });

  it("says nothing matches when a filter leaves nothing, and keeps the filters", async () => {
    log();
    worker.use(
      http.get("*/people-security-log", () => HttpResponse.json({ events: [], total: 0 })),
    );
    const screen = await renderApp("/people?tab=activity&kind=sign_in_refused");
    await expect.element(screen.getByText("Rien ne correspond à ces filtres.")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: /^Événement / })).toBeVisible();
  });
});
