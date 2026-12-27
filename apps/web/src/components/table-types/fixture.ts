// A project whose own table holds its people (ADR 0100): the tables of its branch, their types, and
// what the extensions of the tests ask of them.
import { HttpResponse, http, type JsonBodyType, type PathParams } from "msw";

import { getGetRepositoryMockHandler } from "#src/api/generated/api.msw";
import type {
  ElementIndex,
  Repository,
  SetTableTypeBody,
  TableTypesTypesItem,
} from "#src/api/generated/api.schemas";
import { linkedRepository } from "#src/test-fixtures";

const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};

export const CLIENTS = "packages/db/src/tables/clients.table.ts";
const CLIENTS_CODE = `import { sql } from "drizzle-orm";
import { boolean, snakeCase, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const clientsTable = snakeCase.table("clients", {
  id: uuid().primaryKey().default(sql\`uuidv7()\`),
  prenom: text().notNull(),
  nom: text().notNull(),
  courriel: text().notNull().unique(),
  bloque: boolean().notNull().default(false),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
`;

const at = (line: number) => ({ from: line * 10, to: line * 10 + 5, line, endLine: line });
const tableOf = (
  name: string,
  ...columns: [string, string][]
): ElementIndex["elements"][number] => ({
  kind: "table",
  path: `packages/db/src/tables/${name}.table.ts`,
  at: at(4),
  declaredAs: `${name}Table`,
  name,
  columns: [
    { name: "id", type: "uuid", at: at(5), filled: true, primaryKey: true },
    ...columns.map(([column, type], index) => ({ name: column, type, at: at(6 + index) })),
  ],
});
const index: ElementIndex = {
  branch: "main",
  head: HEAD,
  oldVersionColumns: [],
  permissionUses: [],
  truncated: false,
  problems: [],
  elements: [
    tableOf(
      "clients",
      ["prenom", "text"],
      ["nom", "text"],
      ["courriel", "text"],
      ["bloque", "boolean"],
      ["created_at", "timestamp"],
    ),
    tableOf("commandes", ["client_id", "uuid"]),
    tableOf("equipes", ["nom", "text"]),
    tableOf("produits", ["nom", "text"]),
  ],
};

export const BASIC = { key: "neithly-com--basic-auth", name: "Basic Auth" };
export const GITHUB = { key: "neithly-com--github-auth", name: "GitHub Auth" };
export const SCOPE = { key: "neithly-com--scope", name: "Portée" };

type Need = TableTypesTypesItem["asked"][number]["columns"][number];
export const need = (
  name: string,
  label: string,
  kind: string,
  more: Partial<Need> = {},
): Need => ({
  name,
  label,
  kind,
  optional: false,
  unique: false,
  ignoreCase: false,
  ...more,
});
export const EMAIL = need("email", "E-mail", "text", { unique: true, ignoreCase: true });
export const BLOCKED = need("blocked", "Compte bloqué", "boolean", { optional: true });

/** The people, asked for by two extensions and held by `clients`. */
export const people: TableTypesTypesItem = {
  type: "users",
  label: "Users",
  extension: null,
  unique: true,
  asked: [
    { extension: BASIC, columns: [EMAIL, BLOCKED] },
    { extension: GITHUB, columns: [EMAIL, BLOCKED] },
  ],
  tables: [
    {
      table: "clients",
      id: "id",
      name: ["prenom", "nom"],
      columns: {
        [BASIC.key]: { email: "courriel", blocked: "bloque" },
        [GITHUB.key]: { email: "courriel", blocked: "bloque" },
      },
    },
  ],
};
export const groups: TableTypesTypesItem = {
  type: `${SCOPE.key}:groups`,
  label: "Groupes",
  extension: SCOPE,
  unique: true,
  asked: [{ extension: SCOPE, columns: [need("name", "Nom", "text")] }],
  tables: [{ table: "equipes", id: "id", name: [], columns: { [SCOPE.key]: { name: "nom" } } }],
};

/** The branch, whose types a test sets, and what was asked to change in them. */
export function typedProject(types: TableTypesTypesItem[]) {
  const state: {
    types: TableTypesTypesItem[];
    sent: SetTableTypeBody[];
    /** The refusal of the next change. */
    refuse?: JsonBodyType;
    /** The types, or the index of the branch, cannot be read. */
    unread?: "types" | "index";
    /** Why the types cannot be read, as the server says it. */
    why?: JsonBodyType;
    /** A change waits for it before it is answered. */
    hold?: Promise<void>;
    drafts: Map<string, string>;
    /** How many times the types were read. */
    reads: number;
    /** The index the branch answers with, instead of the one of the fixture. */
    index?: ElementIndex;
  } = { types, sent: [], reads: 0, drafts: new Map() };
  const draftOf = (path: string, content: string) => ({
    branch: "main",
    path,
    kind: "changed",
    encoding: "utf-8",
    baseSha: "a".repeat(40),
    content,
    updatedAt: "2026-12-14T09:00:01.000Z",
    savedBy: null,
  });
  const handlers = [
    getGetRepositoryMockHandler(repository),
    http.get("*/projects/:projectId/repository/index", () =>
      state.unread === "index"
        ? new HttpResponse(null, { status: 500 })
        : HttpResponse.json(state.index ?? index),
    ),
    http.get("*/projects/:projectId/table-types", ({ request }) => {
      state.reads += 1;
      return state.unread === "types"
        ? HttpResponse.json(state.why ?? null, { status: state.why ? 409 : 500 })
        : HttpResponse.json({
            branch: new URL(request.url).searchParams.get("branch"),
            types: state.types,
          });
    }),
    http.put<PathParams, SetTableTypeBody>(
      "*/projects/:projectId/table-types",
      async ({ request }) => {
        state.sent.push(await request.json());
        await state.hold;
        if (state.refuse) return HttpResponse.json(state.refuse, { status: 409 });
        return HttpResponse.json({ branch: "main", files: ["packages/db/src/table-types.ts"] });
      },
    ),
    http.get("*/projects/:projectId/repository/tree", ({ request }) =>
      HttpResponse.json({
        branch: "main",
        path: new URL(request.url).searchParams.get("path") ?? "",
        entries: [],
      }),
    ),
    http.get("*/projects/:projectId/repository/file", ({ request }) => {
      const path = new URL(request.url).searchParams.get("path") ?? "";
      return HttpResponse.json({
        branch: "main",
        path,
        sha: "a".repeat(40),
        commit: HEAD,
        size: CLIENTS_CODE.length,
        encoding: "utf-8",
        content: CLIENTS_CODE,
      });
    }),
    http.get("*/projects/:projectId/repository/drafts", () =>
      HttpResponse.json({
        branch: "main",
        head: HEAD,
        drafts: [...state.drafts].map(([path, content]) => {
          const { content: _, ...summary } = draftOf(path, content);
          return summary;
        }),
      }),
    ),
    http.get("*/projects/:projectId/repository/drafts/file", ({ request }) => {
      const path = new URL(request.url).searchParams.get("path") ?? "";
      const content = state.drafts.get(path);
      return content === undefined
        ? HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 })
        : HttpResponse.json(draftOf(path, content));
    }),
    http.put<PathParams, { path: string; content: string }>(
      "*/projects/:projectId/repository/drafts",
      async ({ request }) => {
        const { path, content } = await request.json();
        state.drafts.set(path, content);
        return HttpResponse.json(draftOf(path, content));
      },
    ),
    http.post<PathParams, { content: string }>(
      "*/projects/:projectId/repository/format",
      async ({ request }) => {
        const { content } = await request.json();
        return HttpResponse.json({ content });
      },
    ),
  ];
  return { state, handlers };
}
