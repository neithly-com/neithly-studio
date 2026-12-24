import { describe, expect, it } from "vitest";

import type { ControllerEdit } from "./edit-controller";
import { applyChanges, editWorkflow, readFile } from "./index";

// What the editor writes in a controller: the documentation of a route, what it reads, its
// removal, a new route. Each write leaves a file the reader reads again as the same routes.

const PATH = "apps/api/src/clients/clients.controller.ts";

const CONTROLLER = `import { Controller, Get } from "@nestjs/common";
import { clientsTable } from "@repo/db";

@Controller("clients")
export class ClientsController {
  @Get()
  async list() {
    return [];
  }

  @Get("other")
  async other() {
    return this.compute();
  }
}
`;

const made = (edit: ControllerEdit, text = CONTROLLER) => {
  const result = editWorkflow(PATH, text, edit);
  return "refused" in result ? { refused: result.refused } : applyChanges(text, result.changes);
};
const routesOf = (text: string) =>
  readFile(PATH, text).routes?.map(({ method, route }) => `${method} ${route}`);

describe("the documentation of a route", () => {
  it("writes @ApiOperation, changes it, and takes it off", () => {
    const written = made({
      kind: "route-doc",
      route: "GET /clients",
      summary: "Lister les clients",
      description: "Triés par nom.",
    }) as string;
    expect(written).toContain(
      '@ApiOperation({ summary: "Lister les clients", description: "Triés par nom." })',
    );
    expect(written).toContain('import { ApiOperation } from "@nestjs/swagger"');
    expect(readFile(PATH, written).flows?.[0]?.doc).toMatchObject({
      summary: "Lister les clients",
    });
    const changed = made(
      { kind: "route-doc", route: "GET /clients", summary: "Les clients" },
      written,
    ) as string;
    expect(changed).toContain('@ApiOperation({ summary: "Les clients" })');
    expect(changed.match(/@ApiOperation/g)).toHaveLength(1);
    const none = made({ kind: "route-doc", route: "GET /clients" }, changed) as string;
    expect(none).not.toContain("summary");
    expect(routesOf(none)).toEqual(["GET /clients", "GET /clients/other"]);
  });

  it("refuses a decorator that says more than a summary and a description", () => {
    const text = CONTROLLER.replace(
      "  @Get()\n",
      '  @Get()\n  @ApiOperation({ summary: "x", deprecated: true })\n',
    );
    expect(made({ kind: "route-doc", route: "GET /clients", summary: "y" }, text)).toMatchObject({
      refused: expect.any(String),
    });
  });
});

describe("what a route reads", () => {
  it("answers with the rows of a table, and adds the database it needs", () => {
    const written = made({
      kind: "route-read",
      route: "GET /clients",
      table: "clientsTable",
      orderBy: "name",
    }) as string;
    expect(written).toContain(
      "return this.db.select().from(clientsTable).orderBy(clientsTable.name);",
    );
    expect(written).toContain("constructor(private readonly db: Db) {}");
    expect(written).toContain('import { clientsTable, Db } from "@repo/db"');
    expect(readFile(PATH, written).flows?.[0]?.outline[0]).toMatchObject({
      kind: "step",
      database: { operation: "list" },
    });
  });

  it("refuses a route that already does something", () => {
    expect(
      made({ kind: "route-read", route: "GET /clients/other", table: "clientsTable" }),
    ).toMatchObject({
      refused: expect.any(String),
    });
    expect(
      made({ kind: "route-read", route: "GET /nowhere", table: "clientsTable" }),
    ).toMatchObject({
      refused: expect.any(String),
    });
    expect(made({ kind: "route-read", route: "GET /clients", table: "a b" })).toMatchObject({
      refused: expect.any(String),
    });
  });
});

describe("removing and adding routes", () => {
  it("removes a route with its decorators", () => {
    const removed = made({ kind: "route-remove", route: "GET /clients" }) as string;
    expect(routesOf(removed)).toEqual(["GET /clients/other"]);
    expect(removed).not.toContain("return [];");
  });

  it("adds a route, and refuses one the controller has", () => {
    const added = made({ kind: "route-new", method: "POST", path: "ping" }) as string;
    expect(routesOf(added)).toEqual(["GET /clients", "GET /clients/other", "POST /clients/ping"]);
    expect(made({ kind: "route-new", method: "GET", path: "other" })).toMatchObject({
      refused: expect.any(String),
    });
    expect(made({ kind: "route-new", method: "GET", path: "a b" })).toMatchObject({
      refused: expect.any(String),
    });
  });

  it("adds the five routes of a table, the writes behind the key of the API", () => {
    const empty = `import { Controller } from "@nestjs/common";

@Controller("sites")
export class SitesController {}
`;
    const written = made(
      { kind: "route-new", method: "GET", path: "sites", table: "sitesTable", crud: true },
      empty,
    ) as string;
    expect(
      readFile(PATH, written).routes?.map(({ method, route }) => `${method} ${route}`),
    ).toEqual([
      "GET /sites/sites",
      "GET /sites/sites/:id",
      "POST /sites/sites",
      "PATCH /sites/sites/:id",
      "DELETE /sites/sites/:id",
    ]);
    expect(written.match(/@ForKey\(\)/g)).toHaveLength(3);
    expect(written).toContain('import { ForKey } from "#src/apps/api-key.guard"');
    expect(written).toContain("constructor(private readonly db: Db) {}");
    expect(readFile(PATH, written).flows?.[0]?.outline[0]).toMatchObject({
      database: { operation: "list" },
    });
  });
});
