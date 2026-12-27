import { describe, expect, it } from "vitest";

import { type BuildDefinition, buildPlans } from "./build";
import { checkExtension } from "./check";
import { manifestOf } from "./manifest";
import { FILES } from "./table-needs.fixture";
import { typeTextKeys } from "./type-texts";

// The texts of an extension that have a key (ADR 0100, 0099): the labels of its table types and
// its description, in its `locales/<language>.json`.

const definition: BuildDefinition = { id: "acme/teams", targets: ["nestjs"] };
const manifest = {
  manifest: 2,
  kind: "module",
  id: "acme/teams",
  name: "Teams",
  version: "1.0.0",
  description: "Keeps teams.",
  license: "MIT",
  icon: "assets/icon.png",
  targets: ["nestjs"],
  engines: { plan: "1", "neithly-studio": ">=2026.12.27" },
  permissions: {},
};
const images = { "assets/icon.png": { width: 256, height: 256 } };

const FRENCH = JSON.stringify({
  extension: { description: "Garde les équipes." },
  types: {
    groups: { label: "Groupes", columns: { name: "Nom", parent: "Groupe parent" } },
    users: { columns: { email: "E-mail" } },
  },
});

const sources = (locales: Record<string, string> = {}) => ({
  ...FILES,
  "README.md": "# Teams\n",
  ...locales,
});

/** What `build` writes, and the files with the plans it builds, as an author commits them. */
const committed = (files: Record<string, string>, written: Record<string, unknown> = manifest) => {
  const { plans } = buildPlans(definition, files);
  const made = manifestOf(definition, files, plans, written);
  return {
    made,
    files: {
      ...files,
      ...Object.fromEntries(
        plans.map(({ key, plan }) => [`plans/${key}.json`, JSON.stringify(plan)]),
      ),
    },
  };
};
const checked = (files: Record<string, string>, said: unknown) =>
  checkExtension({ manifest: said, definition, files, images });

describe("the description of an extension, translated by build", () => {
  it("is written in the manifest for each language that has it, and goes when it is gone", () => {
    const { made } = committed(sources({ "locales/fr.json": FRENCH }));
    expect(made.descriptions).toEqual({ fr: "Garde les équipes." });
    expect(made.description).toBe("Keeps teams.");

    const { made: again } = committed(
      sources({ "locales/fr.json": JSON.stringify({ types: {} }) }),
      made,
    );
    expect(again).not.toHaveProperty("descriptions");
  });

  it("is checked: a manifest that does not say it, or says one that is gone, is refused", () => {
    const withFrench = committed(sources({ "locales/fr.json": FRENCH }));
    expect(checked(withFrench.files, withFrench.made)).toEqual([]);

    const unsaid = { ...withFrench.made, descriptions: undefined };
    expect(checked(withFrench.files, unsaid)).toContain(
      "extension.json: descriptions is not what extension.ts says: run neithly-studio extension build",
    );

    const gone = committed(sources());
    expect(checked(gone.files, { ...gone.made, descriptions: { fr: "Vieux." } })).toContain(
      "extension.json: descriptions is not what extension.ts says: run neithly-studio extension build",
    );
  });

  it("leaves an extension published with no translation as it is", () => {
    const plain = committed(sources());
    expect(plain.made).not.toHaveProperty("descriptions");
    expect(checked(plain.files, plain.made)).toEqual([]);
  });
});

describe("the labels of the table types, by key in the locales", () => {
  const keys = typeTextKeys(
    buildPlans(definition, sources()).plans.flatMap((p) => p.plan.operations),
  );

  it("names the type, each of its columns and each column asked of the people", () => {
    expect(keys.toSorted()).toEqual(
      [
        "types.groups.label",
        "types.groups.columns.name",
        "types.groups.columns.parent",
        "types.groups.columns.owner",
        "types.users.columns.email",
        "types.users.columns.blocked",
      ].toSorted(),
    );
  });

  it("are accepted by check while the type and the column exist", () => {
    const { made, files } = committed(sources({ "locales/fr.json": FRENCH }));
    expect(checked(files, made)).toEqual([]);
  });

  it.each([
    ["a type that is gone", { types: { teams: { label: "Équipes" } } }, "types.teams.label"],
    [
      "a column that is gone",
      { types: { groups: { columns: { colour: "Couleur" } } } },
      "types.groups.columns.colour",
    ],
    ["the label of the people", { types: { users: { label: "Gens" } } }, "types.users.label"],
  ])("are refused for %s", (_what, texts, key) => {
    const { made, files } = committed(sources({ "locales/fr.json": JSON.stringify(texts) }));
    expect(checked(files, made)).toContain(
      `locales/fr.json: nothing says "${key}" any more: remove it`,
    );
  });
});
