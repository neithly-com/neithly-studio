// The services the extensions ask of a project (ADR 0104): agreed to when one is added or updated,
// changed after on its page, and seen for the whole project in its settings, with who answers.
import "./styles.css";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import {
  getGetRepositoryMockHandler,
  getListExtensionsMockHandler,
  getListProjectsMockHandler,
} from "#src/api/generated/api.msw";
import type {
  ExtensionItem,
  ExtensionPreview,
  ProjectServices,
} from "#src/api/generated/api.schemas";
import { useEditorClock } from "#src/editor-clock";
import {
  linkedRepository,
  MAIN_API,
  PRODUCTION,
  project as base,
  signedIn,
} from "#src/test-fixtures";
import { emptyPreview } from "#src/test-preview";
import { mockApi, renderApp } from "#src/testing";

const STRIPE = "acme--stripe";
const stripe: ExtensionItem = {
  id: STRIPE,
  name: "Stripe",
  version: "1.2.0",
  description: "Encaisser des paiements et suivre les remboursements.",
  type: "module",
  tier: "community",
  source: {
    repository: "acme/stripe",
    folder: "",
    ref: "v1.2.0",
    commit: "a".repeat(40),
    installedAt: "2026-12-20T01:00:00.000Z",
  },
  family: null,
  language: null,
  model: false,
  targets: ["nestjs"],
  icon: null,
  banner: null,
  tools: [],
  uses: [],
  planSettings: [
    { name: "test", options: [], default: true, label: { en: "Test mode", fr: "Mode test" } },
  ],
};

// Production protects `main`: the changes of the extensions go to `dev`.
const project = {
  ...base,
  environments: base.environments.map((environment) =>
    environment.slug === "local"
      ? { ...environment, branch: "dev" }
      : { ...environment, branch: "main", protected: true },
  ),
};
const repository = {
  ...linkedRepository,
  workspace: {
    defaultBranch: "main",
    branches: [
      { name: "dev", head: "1".repeat(40), committedAt: "2026-12-20T00:00:00.000Z" },
      { name: "main", head: "2".repeat(40), committedAt: "2026-12-20T00:00:00.000Z" },
    ],
  },
};

const CODE = { key: "project", name: null };
const SMTP = { key: "neithly-com--smtp", name: "SMTP" };
const S3 = { key: "neithly-com--s3", name: "S3" };
type Asked = ExtensionPreview["services"][number];
const asks = (service: Asked["service"], given: Partial<Asked> = {}): Asked => ({
  extension: STRIPE,
  extensionName: "Stripe",
  service,
  brought: null,
  allowed: null,
  who: CODE,
  options: [CODE],
  unanswered: [],
  ...given,
});
const EMAIL = asks("email", { who: SMTP, options: [SMTP, CODE] });
const FILES = asks("files", { who: S3, options: [S3, CODE] });

const installed = {
  slug: STRIPE,
  id: "acme/stripe",
  version: "1.2.0",
  apps: ["api"],
  settings: { test: true },
  tables: [],
  routes: [],
  providers: [],
  overrides: {},
  reason: "chosen",
  provides: [],
  requires: [],
};

const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  getGetRepositoryMockHandler(repository),
  getListExtensionsMockHandler({ extensions: [stripe], unread: 0 }),
  http.get("*/session", () => HttpResponse.json(signedIn)),
  http.get("*/marketplace", () =>
    HttpResponse.json({ fetchedAt: null, stale: false, extensions: [] }),
  ),
  http.get("*/projects/:projectId/applications", () =>
    HttpResponse.json({
      branch: "dev",
      devBranch: "dev",
      problem: null,
      changed: false,
      applications: project.applications,
      kinds: { [MAIN_API]: "nestjs" },
      unrecognised: [],
    }),
  ),
);

/** What the API was sent, by route. */
let sent: { previews: unknown[]; adds: unknown[]; choices: unknown[] };
beforeEach(async () => {
  sent = { previews: [], adds: [], choices: [] };
  await page.viewport(1280, 900);
});

/** A plan with nothing to say but what is `given`. */
const planOf = (given: Partial<ExtensionPreview>): ExtensionPreview => ({
  ...emptyPreview,
  plan: "test=true",
  settings: { test: true },
  files: [{ path: `packages/${STRIPE}/src/pay.ts`, change: "added" }],
  tables: ["stripe_payments"],
  ...given,
});

/** The branch has Stripe in `version`, or not; an add asks for `services`. */
function withPreview(services: Asked[], version?: string) {
  worker.use(
    http.get("*/projects/:projectId/extensions", () =>
      HttpResponse.json({
        branch: "dev",
        extensions: version === undefined ? [] : [{ ...installed, version }],
      }),
    ),
    http.post("*/projects/:projectId/extensions/:id/preview", async ({ request }) => {
      const body = (await request.json()) as { services?: Record<string, string | null> };
      sent.previews.push(body);
      return HttpResponse.json(
        planOf({
          installed: version ?? null,
          // As the API answers it: who is chosen answers from then on.
          services: services.map((asked) => {
            const who = body.services?.[asked.service];
            return who === undefined
              ? asked
              : {
                  ...asked,
                  who: asked.options.find((option) => option.key === who) ?? null,
                  unanswered: who === null ? ["api"] : [],
                };
          }),
        }),
      );
    }),
    http.post("*/projects/:projectId/extensions/:id", async ({ request }) => {
      sent.adds.push(await request.json());
      return HttpResponse.json(
        { branch: "dev", files: ["a.ts"], extensions: [STRIPE] },
        { status: 201 },
      );
    }),
  );
}

async function openStep(title: string) {
  const screen = await renderApp(`/extensions/${STRIPE}?project=boutique`);
  await screen.getByRole("button", { name: "Ajouter aux applications de Boutique" }).click();
  const dialog = screen.getByRole("dialog", { name: title });
  await dialog.getByRole("button", { name: "Continuer" }).click();
  await dialog.getByRole("button", { name: "Continuer" }).click();
  await expect.element(dialog.getByText(/^\d?Services$/)).toBeVisible();
  return { screen, dialog };
}

describe("the services an extension asks for when it is added", () => {
  it("are all allowed at the start, and the add says what the person refused", async () => {
    withPreview([EMAIL, FILES]);
    const { dialog } = await openStep("Ajouter Stripe à Boutique");
    await expect
      .element(dialog.getByText("Ce que Stripe pourra faire avec les services du projet."))
      .toBeVisible();
    await expect.element(dialog.getByText("Par SMTP")).toBeVisible();
    const email = dialog.getByRole("switch", { name: "Stripe : E-mails" });
    const files = dialog.getByRole("switch", { name: "Stripe : Fichiers" });
    await expect.element(email).toBeChecked();
    await expect.element(files).toBeChecked();

    await files.click();
    await expect
      .element(dialog.getByText("Refusé : elle ne pourra ni garder ni relire de fichier."))
      .toBeVisible();
    await dialog.getByRole("button", { name: "Continuer" }).click();
    await dialog.getByRole("button", { name: "Ajouter en brouillons" }).click();
    await expect.element(page.getByText(/est ajouté en brouillons sur dev/)).toBeVisible();
    expect(sent.adds).toEqual([
      { branch: "dev", apps: ["api"], settings: { test: true }, allow: { [STRIPE]: ["email"] } },
    ]);
  });

  it("offers to choose who answers one that no one does, and says what fails meanwhile", async () => {
    withPreview([EMAIL, asks("files", { who: null, options: [CODE], unanswered: ["api"] })]);
    const { dialog } = await openStep("Ajouter Stripe à Boutique");
    const who = dialog.getByRole("combobox", { name: "Fichiers : qui répond" });
    await expect.element(who).toHaveValue("");
    const missing = dialog.getByRole("button", { name: /^Personne ne répond à « Fichiers »/ });
    await expect.element(missing).toBeVisible();

    await who.selectOptions("Code du projet");
    await expect.element(missing).not.toBeInTheDocument();
    // Still there to change one's mind.
    await expect.element(who).toHaveValue("project");
    await dialog.getByRole("button", { name: "Continuer" }).click();
    await dialog.getByRole("button", { name: "Ajouter en brouillons" }).click();
    await expect.element(page.getByText(/est ajouté en brouillons sur dev/)).toBeVisible();
    expect(sent.adds).toEqual([
      expect.objectContaining({
        allow: { [STRIPE]: ["email", "files"] },
        services: { files: "project" },
      }),
    ]);
  });

  it("puts first the one an update asks for the first time, and keeps a refusal made before", async () => {
    withPreview([{ ...EMAIL, allowed: true }, { ...FILES, allowed: false }, asks("ai")], "1.1.0");
    const { dialog } = await openStep("Mettre à jour Stripe de 1.1.0 à 1.2.0");
    await expect.element(dialog.getByText("Stripe 1.2.0 demande un service de plus")).toBeVisible();
    await expect
      .element(dialog.getByText("La version 1.1.0 ne se servait pas de votre modèle d'IA."))
      .toBeVisible();
    await expect.element(dialog.getByText("Nouveau")).toBeVisible();
    const switches = dialog.getByRole("switch");
    await expect.element(switches.nth(0)).toHaveAccessibleName("Stripe : Modèle d'IA");
    await expect.element(switches.nth(0)).toBeChecked();
    await expect.element(switches.nth(1)).toBeChecked();
    await expect.element(switches.nth(2)).not.toBeChecked();
    await dialog.getByRole("button", { name: "Continuer" }).click();
    await dialog.getByRole("button", { name: "Mettre à jour en brouillons" }).click();
    await expect.poll(() => sent.adds).toHaveLength(1);
    expect(sent.adds[0]).toMatchObject({ allow: { [STRIPE]: ["email", "ai"] } });
  });

  it("says one another extension brings in the words of its author, with whose it is", async () => {
    const PAYMENT = "acme--payment.payment";
    withPreview([
      asks(PAYMENT, {
        brought: { id: "acme/payment", name: "Paiement", label: "Paiements" },
        who: null,
        unanswered: ["api"],
      }),
    ]);
    const { dialog } = await openStep("Ajouter Stripe à Boutique");
    await expect
      .element(dialog.getByText("Se servir du service que Paiement apporte"))
      .toBeVisible();
    await expect
      .element(dialog.getByRole("button", { name: /^Personne ne répond à « Paiements »/ }))
      .toBeVisible();
    await dialog
      .getByRole("combobox", { name: "Paiements : qui répond" })
      .selectOptions("Code du projet");
    await dialog.getByRole("button", { name: "Continuer" }).click();
    await dialog.getByRole("button", { name: "Ajouter en brouillons" }).click();
    await expect.poll(() => sent.adds).toHaveLength(1);
    expect(sent.adds[0]).toMatchObject({
      allow: { [STRIPE]: [PAYMENT] },
      services: { [PAYMENT]: "project" },
    });
  });

  it("has no step for an extension that asks for none", async () => {
    withPreview([]);
    const screen = await renderApp(`/extensions/${STRIPE}?project=boutique`);
    await screen.getByRole("button", { name: "Ajouter aux applications de Boutique" }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByRole("button", { name: "Continuer" }).click();
    await dialog.getByRole("button", { name: "Continuer" }).click();
    await expect
      .element(dialog.getByRole("button", { name: "Ajouter en brouillons" }))
      .toBeVisible();
    expect(dialog.getByText(/^\d?Services$/).elements()).toHaveLength(0);
    expect(sent.previews[0]).not.toHaveProperty("allow");
  });
});

type Service = ProjectServices["services"][number];
const by = (id: string, name: string, allowed: boolean, unanswered: string[] = []) => ({
  key: id.replace("/", "--"),
  id,
  name,
  allowed,
  unanswered,
});
const services = (): Service[] => [
  {
    service: "email",
    brought: null,
    who: SMTP,
    options: [SMTP, CODE],
    variables: ["SMTP_HOST", "SMTP_PASSWORD"],
    askedBy: [by("neithly-com/basic-auth", "Basic Auth", true), by("acme/stripe", "Stripe", true)],
  },
  {
    service: "files",
    brought: null,
    who: S3,
    options: [S3, CODE],
    variables: ["S3_BUCKET"],
    askedBy: [by("acme/stripe", "Stripe", true)],
  },
  {
    service: "ai",
    brought: null,
    who: CODE,
    options: [CODE],
    variables: [],
    askedBy: [by("acme/stripe", "Stripe", false)],
  },
];

/** The services of the branch, changed by what the API is sent as it changes them. */
function withServices(
  version = "1.2.0",
  now = services(),
  announced: () => Partial<ExtensionPreview> = () => ({}),
) {
  worker.use(
    http.get("*/projects/:projectId/extensions", () =>
      HttpResponse.json({ branch: "dev", extensions: [{ ...installed, version }] }),
    ),
    http.get("*/projects/:projectId/services", () =>
      HttpResponse.json({ branch: "dev", services: now }),
    ),
    http.put("*/projects/:projectId/services", async ({ request }) => {
      const body = (await request.json()) as {
        services?: Record<string, string | null>;
        allow?: Record<string, string[]>;
      };
      sent.choices.push(body);
      for (const each of now) {
        const who = body.services?.[each.service];
        if (who !== undefined) each.who = each.options.find(({ key }) => key === who) ?? null;
        for (const asked of each.askedBy) {
          const allowed = body.allow?.[asked.key];
          if (allowed) asked.allowed = allowed.includes(each.service);
          asked.unanswered = each.who === null ? ["api"] : [];
        }
      }
      const files = Object.values(body.services ?? {}).includes("project")
        ? ["apps/api/src/email.answer.ts"]
        : [];
      return HttpResponse.json(
        { branch: "dev", files: ["neithly-studio.extensions.json", ...files], extensions: [] },
        { status: 201 },
      );
    }),
    http.post("*/projects/:projectId/extensions/:id/preview", () =>
      HttpResponse.json(planOf({ installed: version, ...announced() })),
    ),
    http.post("*/projects/:projectId/extensions/:id", async ({ request }) => {
      sent.adds.push(await request.json());
      return HttpResponse.json({ branch: "dev", files: [], extensions: [STRIPE] }, { status: 201 });
    }),
  );
}

describe("the services of a project", () => {
  const open = () => renderApp("/projects/boutique/settings?tab=services");

  it("say who answers and who asks, and each choice is written as drafts at once", async () => {
    withServices();
    const screen = await open();
    const ai = screen.getByRole("button", { name: "stripe : Modèle d'IA" });
    await expect.element(ai).toHaveAttribute("aria-pressed", "false");
    await ai.hover();
    await expect
      .element(screen.getByText("stripe est refusée. Cliquez pour autoriser."))
      .toBeVisible();
    await ai.click();
    await expect.element(ai).toHaveAttribute("aria-pressed", "true");
    await expect.element(screen.getByText(/C'est écrit en brouillons sur dev/)).toBeVisible();

    const who = screen.getByRole("combobox", { name: "E-mails : qui répond" });
    await who.click();
    await screen.getByRole("option", { name: "Code du projet" }).click();
    await expect
      .element(screen.getByText(/complétez apps\/api\/src\/email.answer.ts/))
      .toBeVisible();
    await who.click();
    await screen.getByRole("option", { name: "Personne" }).click();
    await expect
      .element(screen.getByRole("button", { name: /^Personne ne répond à « E-mails »/ }))
      .toBeVisible();
    expect(sent.choices).toEqual([
      { branch: "dev", allow: { [STRIPE]: ["email", "files", "ai"] } },
      { branch: "dev", services: { email: "project" } },
      { branch: "dev", services: { email: null } },
    ]);
  });

  it("list one an extension brings, with whose it is", async () => {
    withServices("1.2.0", [
      ...services(),
      {
        service: "acme--payment.payment",
        brought: { id: "acme/payment", name: "Paiement", label: "Paiements" },
        who: null,
        options: [CODE],
        variables: [],
        askedBy: [by("acme/stripe", "Stripe", true, ["api"])],
      },
    ]);
    const screen = await open();
    const row = screen.getByRole("row", { name: /Paiements/ });
    await expect.element(row.getByText("Un service que Paiement apporte au projet")).toBeVisible();
    await expect.element(row.getByText("payment", { exact: true })).toBeVisible();
    await row.getByRole("button", { name: "stripe : Paiements" }).click();
    await expect
      .poll(() => sent.choices)
      .toEqual([{ branch: "dev", allow: { [STRIPE]: ["email", "files"] } }]);
  });

  it("say which variable of who answers an environment lacks, and where to give it", async () => {
    withServices();
    const [local, production] = project.environments;
    worker.use(
      getListProjectsMockHandler({
        projects: [
          {
            ...project,
            environments: [
              { ...local!, slug: "dev", name: "Dev", deployedByTool: true },
              production!,
            ],
          },
        ],
      }),
      http.get("*/projects/:projectId/environments/:id/variables", ({ params }) => {
        const application = { applicationId: MAIN_API, declared: 4 };
        return HttpResponse.json({
          branch: "dev",
          applications:
            params.id === local!.id
              ? [{ ...application, state: "checked", missing: ["DATABASE_URL", "SMTP_HOST"] }]
              : // It could not be told: nothing is said of it here.
                [{ ...application, state: "unreachable", missing: ["SMTP_PASSWORD"] }],
        });
      }),
    );
    const screen = await open();
    const said =
      "SMTP_HOST est sans valeur dans Dev : aucun e-mail ne part. Cliquez pour lui donner une valeur.";
    // Neither a variable no service reads, nor what an environment could not tell.
    const warning = screen.getByRole("link", { name: /sans valeur dans/ });
    await expect.element(warning).toHaveAccessibleName(said);
    await expect
      .element(warning)
      .toHaveAttribute("href", "/projects/boutique/environments/dev/settings");
    await warning.hover();
    await expect.element(screen.getByText("Cliquez pour lui donner une valeur.")).toBeVisible();
  });

  it("send to the environment for a value the tool does not hold", async () => {
    withServices();
    worker.use(
      http.get("*/projects/:projectId/environments/:id/variables", ({ params }) =>
        HttpResponse.json({
          branch: "main",
          applications: [
            {
              applicationId: MAIN_API,
              state: "checked",
              declared: 4,
              missing: params.id === PRODUCTION ? ["SMTP_HOST", "SMTP_PASSWORD"] : [],
            },
          ],
        }),
      ),
    );
    const screen = await open();
    await expect
      .element(
        screen.getByRole("link", {
          name: "SMTP_HOST et SMTP_PASSWORD sont sans valeur dans Production : aucun e-mail ne part. Cliquez pour voir Production.",
        }),
      )
      .toHaveAttribute("href", "/projects/boutique/environments/production");
  });

  it("say in one icon all that is wrong, with where each value lacks", async () => {
    const [email, ...others] = services();
    withServices("1.2.0", [
      { ...email!, askedBy: [by("acme/stripe", "Stripe", true, ["worker"])] },
      ...others,
    ]);
    worker.use(
      getListProjectsMockHandler({
        projects: [
          {
            ...project,
            environments: project.environments.map((environment) => ({
              ...environment,
              deployedByTool: environment.slug !== "production",
              readByBrowser: false,
            })),
          },
        ],
      }),
      http.get("*/projects/:projectId/environments/:id/variables", () =>
        HttpResponse.json({
          branch: "dev",
          applications: [
            { applicationId: MAIN_API, declared: 4, state: "checked", missing: ["SMTP_HOST"] },
          ],
        }),
      ),
    );
    const screen = await open();
    const [first, second] = project.environments;
    await expect
      .element(screen.getByRole("link", { name: /^SMTP répond, mais n'est pas dans worker/ }))
      .toHaveAccessibleName(
        [
          "SMTP répond, mais n'est pas dans worker : ajoutez-la à cette application, ou choisissez qui répond.",
          `SMTP_HOST est sans valeur dans ${first!.name} : aucun e-mail ne part.`,
          `SMTP_HOST est sans valeur dans ${second!.name} : aucun e-mail ne part.`,
          `Cliquez pour voir ${first!.name}.`,
        ].join(" "),
      );
  });

  it("show what is wrong at a press too, for a touch screen", async () => {
    const advance = useEditorClock();
    const [email] = services();
    withServices("1.2.0", [
      {
        ...email!,
        who: null,
        variables: [],
        askedBy: [by("acme/stripe", "Stripe", true, ["api"])],
      },
    ]);
    const screen = await open();
    const warning = screen.getByRole("button", { name: /^Personne ne répond à « E-mails »/ });
    await expect.element(warning).toBeVisible();
    // No pointer over it: what a tap sends.
    (warning.element() as HTMLElement).click();
    const said = screen.getByText(/^Personne ne répond à « E-mails »/);
    await expect.element(said).toBeVisible();
    // A touch is said to leave at once, and it stays to be read.
    warning.element().dispatchEvent(new MouseEvent("mouseleave", { relatedTarget: document.body }));
    await advance(300);
    expect(said.elements()).toHaveLength(1);
    await screen.getByRole("heading", { name: "Réglages du projet" }).click();
    await expect.element(said).not.toBeInTheDocument();
  });

  it("says why a choice was not written, and keeps what the branch has", async () => {
    withServices();
    worker.use(
      http.put("*/projects/:projectId/services", () =>
        HttpResponse.json(
          { statusCode: 409, problem: "branch_protected", message: "The branch dev is protected" },
          { status: 409 },
        ),
      ),
    );
    const screen = await open();
    const files = screen.getByRole("button", { name: "stripe : Fichiers" });
    await files.click();
    await expect.element(screen.getByText(/Le choix n'a pas été écrit/)).toBeVisible();
    await expect.element(files).toHaveAttribute("aria-pressed", "true");
  });

  it("are read by a reader, who changes nothing", async () => {
    withServices();
    worker.use(
      http.get("*/session", () =>
        HttpResponse.json({ ...signedIn, account: { ...signedIn.account, role: "reader" } }),
      ),
    );
    const screen = await open();
    const files = screen.getByRole("button", { name: "stripe : Fichiers" });
    await expect.element(files).toHaveAttribute("aria-disabled", "true");
    // Nothing tells them to click.
    await files.hover();
    await expect.element(screen.getByText("stripe peut s'en servir.")).toBeVisible();
    expect(screen.getByText(/Cliquez/).elements()).toHaveLength(0);
    await expect
      .element(screen.getByRole("combobox", { name: "E-mails : qui répond" }))
      .toBeDisabled();
  });

  it("says when no extension asks for any", async () => {
    withServices("1.2.0", []);
    const screen = await open();
    await expect
      .element(screen.getByText("Aucune extension de dev ne demande de service."))
      .toBeVisible();
  });
});

describe("the settings of an extension in a project", () => {
  const open = () => renderApp(`/extensions/${STRIPE}?project=boutique&tab=settings`);

  it("change the services it may use alone, without installing it again", async () => {
    withServices();
    const screen = await open();
    const apply = screen.getByRole("button", { name: "Appliquer en brouillons" });
    await expect.element(apply).toBeDisabled();
    await expect.element(screen.getByText("Par le code du projet")).toBeVisible();
    await screen.getByRole("switch", { name: "Stripe : Fichiers" }).click();
    await apply.click();
    await expect.element(screen.getByText(/^Appliqué en brouillons sur dev/)).toBeVisible();
    expect(sent.choices).toEqual([{ branch: "dev", allow: { [STRIPE]: ["email"] } }]);
    expect(sent.adds).toEqual([]);
    // It starts again from what the branch says now.
    await expect
      .element(screen.getByRole("switch", { name: "Stripe : Fichiers" }))
      .not.toBeChecked();
    await expect.element(apply).toBeDisabled();
  });

  it("send its settings with the services, and give them back with « Annuler »", async () => {
    withServices();
    const screen = await open();
    const test = screen.getByRole("switch", { name: "Mode test" });
    await test.click();
    await screen.getByRole("button", { name: "Annuler" }).click();
    await expect.element(test).toBeChecked();
    // An application is only added: the one that has it stays, and why is said.
    await screen.getByRole("button", { name: "Retirer API principale" }).click();
    await expect.element(screen.getByText(/Pour la retirer d'une application/)).toBeVisible();
    await test.click();
    await screen.getByRole("button", { name: "Appliquer en brouillons" }).click();
    await expect
      .poll(() => sent.adds)
      .toEqual([
        {
          branch: "dev",
          apps: ["api"],
          settings: { test: false },
          allow: { [STRIPE]: ["email", "files"] },
        },
      ]);
  });

  it("say before writing the files left in conflict, the warnings, and what stops it", async () => {
    let announced: Partial<ExtensionPreview> = {
      conflicts: ["packages/acme--stripe/src/pay.ts"],
      warnings: ["apps/api still imports zod"],
    };
    withServices(undefined, undefined, () => announced);
    const screen = await open();
    await screen.getByRole("switch", { name: "Mode test" }).click();
    await expect.element(screen.getByText("packages/acme--stripe/src/pay.ts")).toBeVisible();
    await expect.element(screen.getByText("apps/api still imports zod")).toBeVisible();
    const apply = screen.getByRole("button", { name: "Appliquer en brouillons" });
    await expect.element(apply).toBeEnabled();

    announced = { problems: ["two routes answer /pay"] };
    await screen.getByRole("switch", { name: "Stripe : Fichiers" }).click();
    await expect.element(screen.getByRole("alert")).toHaveTextContent("two routes answer /pay");
    await expect.element(apply).toBeDisabled();
    expect(sent.adds).toEqual([]);
  });

  it("keep the settings of an older version closed, the services open", async () => {
    withServices("1.1.0");
    const screen = await open();
    await expect.element(screen.getByText(/Cette branche a la version 1.1.0/)).toBeVisible();
    await expect.element(screen.getByRole("switch", { name: "Mode test" })).toBeDisabled();
    await expect.element(screen.getByRole("switch", { name: "Stripe : E-mails" })).toBeEnabled();
  });

  it("say when the services could not be read, and stay open for the rest", async () => {
    withServices();
    let refused = 0;
    worker.use(
      http.get("*/projects/:projectId/services", () => {
        refused += 1;
        return new HttpResponse(null, { status: 500 });
      }),
    );
    const screen = await open();
    await expect.element(screen.getByText("Les services n'ont pas pu être lus.")).toBeVisible();
    const before = refused;
    const test = screen.getByRole("switch", { name: "Mode test" });
    await test.click();
    // Read again, the services that fail once more leave what was changed.
    await screen.getByRole("button", { name: "Réessayer" }).click();
    // Refused with all its retries before the answer changes: else one of them gets the services, and
    // no button is left.
    await expect.poll(() => refused).toBe(before * 2);
    await expect.element(test).not.toBeChecked();
    withServices();
    await screen.getByRole("button", { name: "Réessayer" }).click();
    await expect.element(screen.getByRole("switch", { name: "Stripe : Fichiers" })).toBeEnabled();
    await expect.element(test).not.toBeChecked();
  });

  it("show the services of a protected branch, and change none", async () => {
    withServices();
    worker.use(
      getGetRepositoryMockHandler({
        ...repository,
        workspace: {
          defaultBranch: "main",
          branches: [{ name: "main", head: "1".repeat(40) }],
        },
      }),
    );
    const screen = await open();
    await expect.element(screen.getByText(/main est protégée/)).toBeVisible();
    await expect.element(screen.getByRole("switch", { name: "Stripe : Fichiers" })).toBeDisabled();
  });
});
