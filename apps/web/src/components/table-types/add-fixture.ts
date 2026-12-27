// The server the window that adds an extension talks to, for an extension that asks for tables.
import { HttpResponse, http, type PathParams } from "msw";

import { getListExtensionsMockHandler } from "#src/api/generated/api.msw";
import type {
  AddProjectExtensionBody,
  ExtensionItem,
  TableTypesTypesItem,
} from "#src/api/generated/api.schemas";
import type { BASIC } from "#src/components/table-types/fixture";
import { MAIN_API, project } from "#src/test-fixtures";
import { emptyPreview } from "#src/test-preview";

const extensionOf = ({ key, name }: typeof BASIC): ExtensionItem => ({
  id: key,
  name,
  version: "2.0.0",
  description: null,
  type: "module",
  tier: "official",
  source: {
    repository: "neithly-com/neithly-studio-extensions",
    folder: key,
    ref: "v2.0.0",
    commit: "a".repeat(40),
    installedAt: "2026-12-20T01:00:00.000Z",
  },
  family: null,
  language: null,
  model: false,
  targets: ["nestjs"],
  planSettings: [],
  tools: [],
  uses: [],
  icon: null,
  banner: null,
});
const preview = {
  ...emptyPreview,
  plan: "",
  files: [{ path: "packages/db/src/table-types.ts", change: "added" }],
};

/** What it answers for `added`, which asks for the types `asked`; what it was sent goes in the lists. */
export function addHandlers(
  added: typeof BASIC,
  asked: TableTypesTypesItem[],
  { previewed, sent }: { previewed: AddProjectExtensionBody[]; sent: AddProjectExtensionBody[] },
) {
  return [
    http.get("*/projects/:projectId/applications", () =>
      HttpResponse.json({
        branch: "main",
        devBranch: null,
        problem: null,
        changed: false,
        applications: [project.applications[0]],
        kinds: { [MAIN_API]: "nestjs" },
        unrecognised: [],
      }),
    ),
    http.get("*/projects/:projectId/extensions", () =>
      HttpResponse.json({ branch: "main", extensions: [] }),
    ),
    http.post<PathParams, AddProjectExtensionBody>(
      "*/projects/:projectId/extensions/:id/preview",
      async ({ request }) => {
        const body = await request.json();
        previewed.push(body);
        const problems = body.tableTypes ? [] : ["Choose the table of the type"];
        return HttpResponse.json({ ...preview, tableTypes: asked, problems });
      },
    ),
    http.post<PathParams, AddProjectExtensionBody>(
      "*/projects/:projectId/extensions/:id",
      async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(
          { branch: "main", files: [], extensions: [added.key] },
          { status: 201 },
        );
      },
    ),
    http.get("*/marketplace", () =>
      HttpResponse.json({ extensions: [], fetchedAt: "2026-12-26T00:00:00.000Z", stale: false }),
    ),
    http.get("*/projects/:projectId/extension-screens", () => HttpResponse.json({ screens: [] })),
    getListExtensionsMockHandler({ extensions: [extensionOf(added)], unread: 0 }),
  ];
}
