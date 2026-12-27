import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Db } from "@repo/db";
import { FIXTURE_EXTENSIONS } from "@repo/extensions/fixtures";
import { ExtensionStore } from "@repo/extensions/store";
import { describe, expect, it, onTestFinished } from "vitest";

import { ExtensionsService } from "#src/extensions/extensions.service";
import type { Fetch, GitHub } from "#src/extensions/github";
import { MarketplaceService } from "#src/extensions/marketplace.service";
import type { ApplicationsService } from "#src/projects/applications.service";
import type { ExecutorClient } from "#src/projects/repository/executor-client";

import type { ProjectExtensionsService } from "./project-extensions.service";

// The description of an extension in the other languages (ADR 0099), given beside its sentence.

const INDEX = "https://registry.test/index.json";
const listed = {
  id: "neithly-com/basic-auth",
  key: "neithly-com--basic-auth",
  kind: "module",
  name: "Basic Auth",
  description: "Sign in with an email and a password.",
  author: null,
  categories: [],
  license: null,
  homepage: null,
  repository: "neithly-com/extensions",
  path: "modules/basic-auth",
  icon: null,
  badges: [],
  installs: null,
  latest: "1.0.0",
  versions: [],
};

/** The marketplace over an index that lists these extensions. */
function marketplace(...extensions: object[]) {
  const dir = mkdtempSync(join(tmpdir(), "descriptions-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const get: Fetch = async () => Response.json({ index: 1, extensions });
  return new MarketplaceService(
    { MARKETPLACE_URL: INDEX, TOOL_VERSION: undefined },
    new ExtensionStore(dir),
    get,
  );
}

describe("the descriptions of the marketplace", () => {
  it("are given beside the sentence, and an index with none keeps the sentence", async () => {
    const french = { fr: "Connexion par e-mail et mot de passe." };
    const [translated] = (await marketplace({ ...listed, descriptions: french }).list()).extensions;
    expect(translated).toMatchObject({ description: listed.description, descriptions: french });
    const [plain] = (await marketplace(listed).list()).extensions;
    expect(plain?.description).toBe(listed.description);
    expect(plain?.descriptions).toBeUndefined();
  });

  it("do not remove the extension when they are badly written", async () => {
    const bad = [{ ...listed, descriptions: ["Connexion"] }];
    const { extensions } = await marketplace(...bad, { id: "broken" }).list();
    expect(extensions.map((each) => each.key)).toEqual([listed.key]);
    expect(extensions[0]?.descriptions).toBeUndefined();
  });
});

describe("the description of an extension installed", () => {
  it("is given in the other languages the manifest says", async () => {
    const installed = mkdtempSync(join(tmpdir(), "descriptions-"));
    onTestFinished(() => rmSync(installed, { recursive: true, force: true }));
    cpSync(FIXTURE_EXTENSIONS, installed, { recursive: true });
    const file = join(installed, "example-python", "extension.json");
    const { type: _type, ...manifest } = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(
      file,
      JSON.stringify({
        ...manifest,
        manifest: 2,
        kind: "app-kind",
        id: "neithly-com/example-python",
        descriptions: { fr: "Un exemple." },
      }),
    );
    class Testing extends ExtensionsService {
      protected override async uses() {
        return { byKind: new Map(), byModule: new Map(), unread: 0 };
      }
    }
    const store = new ExtensionStore(installed);
    const service = new Testing(
      {} as Db,
      store,
      {} as ApplicationsService,
      {} as GitHub,
      {} as ExecutorClient,
      { TOOL_VERSION: undefined },
      {} as ProjectExtensionsService,
      { listingOf: async () => ({ state: "unlisted" }) } as unknown as MarketplaceService,
    );
    const [item] = (await service.list()).extensions;
    expect(item).toMatchObject({ descriptions: { fr: "Un exemple." } });
  });
});
