// From Project settings, Services: the variable an environment has no value for (#2018), given in
// the settings of that environment, is no longer said missing once the page is opened again.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";

import {
  getGetRepositoryMockHandler,
  getListExtensionsMockHandler,
  getListProjectsMockHandler,
  getReadDevVariablesMockHandler,
  getSaveEnvironmentMockHandler,
} from "#src/api/generated/api.msw";
import { linkedRepository, MAIN_API, project as base, signedIn } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

const NAME = "SMTP_HOST";
const dev = { ...base.environments[0]!, slug: "dev", name: "Dev", deployedByTool: true };
const project = { ...base, environments: [dev] };
const branches = [{ name: "dev", head: "1".repeat(40), committedAt: "2026-12-20T00:00:00.000Z" }];
let given = false;

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getGetRepositoryMockHandler({
    ...linkedRepository,
    workspace: { defaultBranch: "dev", branches },
  }),
  http.get("*/session", () => HttpResponse.json(signedIn)),
  getListExtensionsMockHandler({ extensions: [], unread: 0 }),
  http.get("*/projects/:projectId/extensions", () =>
    HttpResponse.json({ branch: "dev", extensions: [] }),
  ),
  http.get("*/projects/:projectId/services", () =>
    HttpResponse.json({
      branch: "dev",
      services: [
        {
          service: "email",
          who: { key: "acme--smtp", name: "SMTP" },
          options: [{ key: "acme--smtp", name: "SMTP" }],
          variables: [NAME],
          askedBy: [
            {
              key: "acme--stripe",
              id: "acme/stripe",
              name: "Stripe",
              allowed: true,
              unanswered: [],
            },
          ],
        },
      ],
    }),
  ),
  getReadDevVariablesMockHandler({
    variables: [
      {
        name: NAME,
        source: "user",
        defined: false,
        stored: false,
        readBy: { workflows: [], places: 1 },
      },
    ],
  }),
  http.get("*/projects/:projectId/environments/:id/variables", () =>
    HttpResponse.json({
      branch: "dev",
      applications: [
        { applicationId: MAIN_API, state: "checked", declared: 1, missing: given ? [] : [NAME] },
      ],
    }),
  ),
  getSaveEnvironmentMockHandler(() => {
    given = true;
    return dev;
  }),
  http.get("*/projects/:projectId/environments/:environmentId/*", () =>
    HttpResponse.json(
      { statusCode: 424, problem: "unreachable", message: "not in the test" },
      { status: 424 },
    ),
  ),
);

it("is gone from the services as soon as its value is saved", async () => {
  const screen = await renderApp("/projects/boutique/settings?tab=services");
  const missing = screen.getByText(/^SMTP_HOST sans valeur dans Dev\./);
  await expect.element(missing).toBeVisible();
  await screen.getByRole("link", { name: "Donner une valeur" }).click();
  await screen.getByRole("textbox", { name: `Valeur de ${NAME}` }).fill("smtp.example.com");
  await screen.getByRole("button", { name: "Enregistrer" }).click();
  await expect.element(screen.getByText("Enregistré.")).toBeVisible();

  await screen.getByRole("link", { name: "Réglages du projet" }).click();
  await screen.getByRole("tab", { name: "Services" }).click();
  await expect.element(screen.getByText("E-mails", { exact: true })).toBeVisible();
  await expect.element(missing).not.toBeInTheDocument();
});
