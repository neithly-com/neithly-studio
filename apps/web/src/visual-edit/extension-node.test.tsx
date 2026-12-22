import "../styles.css";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { AT, code, indexOf, INDEXED, open, served, SOON, worker } from "#src/visual-edit/fixtures";

// A step that runs a node of an extension (ADR 0068, #1100): its name and its icon on the
// schema, and a form of the fields the node declares in its drawer, in place of the code.

const node = (
  slug: string,
  [name, does]: [string, string],
  icon: string,
  call: string,
  fields: object[],
  fieldLabels?: Record<string, { en: string; fr: string }>,
) => ({
  kind: "node" as const,
  path: `packages/neithly-com--basic-auth/src/${slug}.node.ts`,
  at: AT,
  extension: "neithly-com--basic-auth",
  slug,
  label: { en: name, fr: name },
  description: { en: does, fr: does },
  category: "auth",
  icon,
  calledAs: [{ app: "api", object: "BasicAuth", function: call }],
  schema: { fields },
  ...(fieldLabels ? { fieldLabels } : {}),
});
const text = { type: "text", code: "z.string()", at: AT };
const NODES = [
  node(
    "hash-password",
    [
      "Chiffrer un mot de passe",
      "Donne l'empreinte à garder à la place d'un mot de passe, comme l'inscription la garde.",
    ],
    "key-round",
    "hashPassword",
    [
      { ...text, name: "password", min: { value: 10 } },
      { name: "cost", type: "number", optional: true, code: "z.number().optional()", at: AT },
    ],
  ),
  node(
    "verify-password",
    [
      "Vérifier un mot de passe",
      "Dit si un mot de passe est celui d'une empreinte gardée par Basic Auth.",
    ],
    "shield-check",
    "verifyPassword",
    [
      { ...text, name: "password" },
      { ...text, name: "hash" },
    ],
    { hash: { en: "Hash", fr: "Empreinte" } },
  ),
];

const workflow = (hash: string, imported = "BasicAuth") => `import { Step } from "@repo/workflow";

import { ${imported} } from "#src/extensions";

@Workflow({ slug: "create-account", trigger: { type: "manual" } })
export class CreateAccountWorkflow {
  async run(input: { email: string; password: string }) {
    const hashPassword = await this.hashPassword();
    const verifyPassword = await this.verifyPassword(input);
    return { valid: verifyPassword.valid };
  }

  @Step()
  async hashPassword() {
    return ${hash};
  }

  @Step()
  async verifyPassword(input: { email: string; password: string }) {
    return BasicAuth.verifyPassword({ password: input.password, hash: "" });
  }
}
`;

/** Opens the drawer of a step of the workflow, its nodes known by the index of the branch. */
async function drawerOf(step: string, file: string) {
  served.shipOrder = file;
  worker.use(
    http.get("*/projects/:projectId/repository/index", () => indexOf([...INDEXED, ...NODES])),
    http.get("*/extensions", () =>
      HttpResponse.json({
        extensions: [{ id: "neithly-com--basic-auth", name: "Basic Auth" }],
        unread: 0,
      }),
    ),
  );
  const screen = await open();
  await screen
    .getByRole("button", { name: new RegExp(`^${step}.*mot de passe`) })
    .first()
    .click();
  return screen.getByRole("complementary", { name: new RegExp(`^${step}`) });
}

const EMPTY = workflow('BasicAuth.hashPassword({ password: "" })');

describe("a step that runs a node of an extension", () => {
  it("has the name of the node, what it does, and a field per input", async () => {
    const drawer = await drawerOf("hashPassword", EMPTY);
    await expect.element(drawer).toHaveAccessibleName("hashPassword · Chiffrer un mot de passe");
    await expect.element(drawer.getByText(/^Basic Auth · Donne l'empreinte/)).toBeVisible();
    const password = drawer.getByRole("group", { name: "password Obligatoire", exact: true });
    await expect.element(password).toMatchTextContent(/texte · 10 caractères au moins/i);
    // Just added: a reference to choose, as for any value still to give.
    await expect
      .element(password.getByRole("combobox"))
      .toHaveAttribute("placeholder", "Choisir une valeur");
    // Optional: no word on it, and nothing to take off while it is not given.
    await expect.element(drawer.getByRole("group", { name: "cost", exact: true })).toBeVisible();
    expect(drawer.getByRole("button", { name: /^Retirer le champ/ }).query()).toBeNull();
    expect(drawer.getByText("runExtensionNode").query()).toBeNull();
  });

  it("writes a name of the run in the call, handed to the method of the step", async () => {
    const drawer = await drawerOf("hashPassword", EMPTY);
    const password = drawer.getByRole("group", { name: /^password/ }).getByRole("combobox");
    await password.fill("input.password");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(code, SOON)
      .toContain("return BasicAuth.hashPassword({ password: input.password });");
    expect(code()).toContain("await this.hashPassword(input);");
    // Its parameter only hands the value over: no « Entrées » beside the field that says it.
    await expect.element(password).toHaveValue("input.password");
    expect(drawer.getByText("Entrées", { exact: true }).query()).toBeNull();
  });

  it("gives an optional field a fixed value, then takes it off", async () => {
    const drawer = await drawerOf("hashPassword", EMPTY);
    const cost = drawer.getByRole("group", { name: "cost", exact: true });
    await cost.getByRole("button", { name: "Valeur fixe" }).click();
    await cost.getByRole("textbox").fill("12");
    await drawer.getByText(/^Basic Auth ·/).click();
    await expect.poll(code, SOON).toContain('BasicAuth.hashPassword({ password: "", cost: 12 })');
    await drawer.getByRole("button", { name: "Retirer le champ cost" }).click();
    await expect.poll(code, SOON).toContain('BasicAuth.hashPassword({ password: "" })');
  });

  it("names a field as its extension does, with the name the code has beside it", async () => {
    const drawer = await drawerOf("verifyPassword", EMPTY);
    const hash = drawer.getByRole("group", { name: "Empreinte Obligatoire", exact: true });
    await expect.element(hash.getByText("hash", { exact: true })).toBeVisible();
    // One with no label shows its name, once.
    const password = drawer.getByRole("group", { name: "password Obligatoire", exact: true });
    await expect.element(password).toBeVisible();
    expect(password.element().querySelector("code")).toBeNull();
  });

  it("shows its code on the other side", async () => {
    const drawer = await drawerOf("hashPassword", EMPTY);
    await drawer
      .getByRole("group", { name: "Vue de l'étape" })
      .getByRole("button", { name: "Code" })
      .click();
    await expect.element(drawer.getByRole("textbox", { name: "Code" })).toBeVisible();
    expect(drawer.getByRole("group", { name: /^password/ }).query()).toBeNull();
  });

  it("reads and writes the call by two names of an older application", async () => {
    const drawer = await drawerOf(
      "hashPassword",
      workflow(
        'runExtensionNode("neithly-com--basic-auth", "hash-password", { password: "", salt: "a" })',
        "BasicAuth, runExtensionNode",
      ),
    );
    // A field the node does not have can only go.
    const salt = drawer.getByRole("group", { name: "salt", exact: true });
    await expect.element(salt).toMatchTextContent(/n'existe pas dans le nœud/);
    await drawer.getByRole("button", { name: "Retirer le champ salt" }).click();
    await expect
      .poll(code, SOON)
      .toContain('runExtensionNode("neithly-com--basic-auth", "hash-password", { password: "" })');
  });

  it("keeps the code of a step that does more than call its node", async () => {
    served.shipOrder = workflow(
      'BasicAuth.hashPassword(await BasicAuth.hashPassword({ password: "" }))',
    );
    worker.use(
      http.get("*/projects/:projectId/repository/index", () => indexOf([...INDEXED, ...NODES])),
    );
    const screen = await open();
    await screen.getByRole("button", { name: /^hashPassword.*Étape de code/ }).click();
    const drawer = screen.getByRole("complementary", { name: /^hashPassword/ });
    await expect.element(drawer.getByRole("textbox", { name: "Code" })).toBeVisible();
    expect(drawer.getByRole("group", { name: /^password/ }).query()).toBeNull();
  });

  it("says an input written as code is changed in the code", async () => {
    const drawer = await drawerOf("hashPassword", workflow("BasicAuth.hashPassword(given)"));
    await expect.element(drawer.getByText("given", { exact: true })).toBeVisible();
    await expect.element(drawer.getByText(/Modifiez-le dans la vue Code/)).toBeVisible();
  });
});
