import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { InstalledExtension } from "@repo/extensions/store";
import type { ExtensionStore } from "@repo/extensions/store";
import type { ExtensionPreview } from "@repo/schemas";
import { afterEach, describe, expect, it } from "vitest";

import { BranchChanges } from "#src/extensions/branch-changes";
import { TableTypesService } from "#src/extensions/table-types.service";
import type { BranchCommits } from "#src/projects/branches/branch-commits.service";
import type { DraftsService } from "#src/projects/branches/drafts.service";
import type { ExecutorClient } from "#src/projects/repository/executor-client";
import type { RepositoryService } from "#src/projects/repository/repository.service";

import { labelled } from "./type-labels";

// The labels of the table types an extension asks for, in the languages of the console (ADR 0100):
// read from its `locales/`, beside the label written in its code.

const email = { name: "email", label: "E-mail", kind: "text", unique: true, ignoreCase: true };
const name = { name: "name", label: "Name", kind: "text" };
const parent = { name: "parent", label: "Parent group", kind: "link", to: "self", optional: true };
const groups = {
  file: "src/types/groups.type.ts",
  label: "Groups",
  unique: true,
  columns: [name, parent],
};
const teams = {
  id: "acme/teams",
  version: "1.0.0",
  source: { repository: "acme/teams", folder: "", commit: "c".repeat(40) },
  plan: "",
  settings: {},
  apps: ["api"],
  files: [],
  tables: [],
  routes: [],
  nodes: [],
  providers: [],
  env: [],
  overrides: {},
  people: [email],
  types: [groups],
};
const FRENCH = JSON.stringify({
  types: {
    groups: { label: "Groupes", columns: { name: "Nom", parent: "Groupe parent" } },
    users: { columns: { email: "Adresse" } },
  },
});
const LOCALES = "packages/acme--teams/locales/fr.json";
const PROJECT: Record<string, string> = {
  "neithly-studio.extensions.json": JSON.stringify({
    version: 9,
    extensions: { "acme--teams": teams },
  }),
  "packages/db/src/schema.ts": "",
};

/** The service on a branch whose files, drafts included, are those given. */
function typesOf(files: Record<string, string>) {
  const drafts = {
    shown: async () => ({
      head: "h",
      read: async (path: string) =>
        path in files
          ? { content: files[path], base: "h", baseSha: "s", previous: null }
          : undefined,
    }),
  } as unknown as DraftsService;
  const service = new TableTypesService(
    { find: () => ({ extension: { name: "Teams" } }) } as unknown as ExtensionStore,
    { fileList: async () => ({ paths: Object.keys(files) }) } as unknown as ExecutorClient,
    drafts,
    {} as unknown as BranchCommits,
    new BranchChanges({} as unknown as RepositoryService, drafts),
  );
  return async () => (await service.read("p", "main")).types;
}

const groupsOf = (types: Awaited<ReturnType<ReturnType<typeof typesOf>>>) =>
  types.find((each) => each.type === "acme--teams:groups")!;
const peopleOf = (types: Awaited<ReturnType<ReturnType<typeof typesOf>>>) =>
  types.find((each) => each.type === "users")!;

describe("the labels of the types of a branch, translated by the extension", () => {
  it("are given beside the written ones, for a type, a column and a column of the people", async () => {
    const types = await typesOf({ ...PROJECT, [LOCALES]: FRENCH })();
    expect(groupsOf(types)).toMatchObject({
      label: "Groups",
      labels: { fr: "Groupes" },
      asked: [
        {
          columns: [
            { name: "name", label: "Name", labels: { fr: "Nom" } },
            { name: "parent", label: "Parent group", labels: { fr: "Groupe parent" } },
          ],
        },
      ],
    });
    expect(peopleOf(types).asked[0]?.columns[0]).toMatchObject({
      label: "E-mail",
      labels: { fr: "Adresse" },
    });
    // The name of the type of the people is the console's own.
    expect(peopleOf(types)).not.toHaveProperty("labels");
  });

  it("are those of the drafts, and an extension with screens is read the same way", async () => {
    const files = {
      ...PROJECT,
      [LOCALES]: FRENCH,
      "packages/acme--teams/members.screen.json": "{}",
    };
    expect(groupsOf(await typesOf(files)())).toMatchObject({ labels: { fr: "Groupes" } });
  });

  it("leave out a language with no key, so that the text of the code shows", async () => {
    const some = JSON.stringify({ types: { groups: { columns: { name: "Nom" } } } });
    const types = await typesOf({ ...PROJECT, [LOCALES]: some })();
    expect(groupsOf(types)).not.toHaveProperty("labels");
    const [first, second] = groupsOf(types).asked[0]!.columns;
    expect(first).toMatchObject({ labels: { fr: "Nom" } });
    expect(second).not.toHaveProperty("labels");
    expect(groupsOf(await typesOf(PROJECT)())).not.toHaveProperty("labels");
  });

  it("are the written ones when the file of a language cannot be read", async () => {
    const types = await typesOf({ ...PROJECT, [LOCALES]: "{ not json" })();
    expect(groupsOf(types)).toMatchObject({ label: "Groups" });
    expect(groupsOf(types)).not.toHaveProperty("labels");
    expect(peopleOf(types).asked[0]?.columns[0]).not.toHaveProperty("labels");
  });
});

describe("the labels of the types of a preview, from the version being added", () => {
  const folders: string[] = [];
  afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
  });
  const stored = (locales: Record<string, string>) => {
    const folder = mkdtempSync(join(tmpdir(), "type-labels-"));
    folders.push(folder);
    mkdirSync(join(folder, "locales"));
    for (const [language, text] of Object.entries(locales)) {
      writeFileSync(join(folder, "locales", `${language}.json`), text);
    }
    return { folder } as unknown as InstalledExtension;
  };
  const preview: ExtensionPreview["tableTypes"] = [
    {
      type: "acme--teams:groups",
      label: "Groups",
      extension: { key: "acme--teams", name: "Teams" },
      unique: true,
      asked: [
        {
          extension: { key: "acme--teams", name: "Teams" },
          columns: [{ ...name, optional: false, unique: false, ignoreCase: false }],
        },
      ],
      tables: [],
    },
  ];

  it("are translated from the files of the extension", () => {
    const [shown] = labelled(preview, [
      { step: { key: "acme--teams" }, stored: stored({ fr: FRENCH }) },
    ]);
    expect(shown).toMatchObject({
      label: "Groups",
      labels: { fr: "Groupes" },
      asked: [{ columns: [{ label: "Name", labels: { fr: "Nom" } }] }],
    });
  });

  it("stay as written with no file of the language", () => {
    const [shown] = labelled(preview, [{ step: { key: "acme--teams" }, stored: stored({}) }]);
    expect(shown).not.toHaveProperty("labels");
    expect(shown?.asked[0]?.columns[0]).not.toHaveProperty("labels");
  });
});
