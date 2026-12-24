import { describe, expect, it } from "vitest";

import type { ControllerEdit } from "./edit-controller";
import { applyChanges, type Edit, editWorkflow, readFile } from "./index";
import type { KnownElement } from "./resolve";
import { uses } from "./route-secrets";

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

/** The columns the console reads of a table: a key, two plain ones, a secret one. */
const COLS = [
  { name: "id", primaryKey: true },
  { name: "name" },
  { name: "email" },
  { name: "passwordHash", secret: true },
];
const DATED = [{ name: "id", primaryKey: true }, { name: "date" }];
const PLAIN = [{ name: "id", primaryKey: true }, { name: "name" }];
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
      columns: PLAIN,
      orderBy: "name",
    }) as string;
    expect(written).toContain(
      "return this.db.select().from(clientsTable).orderBy(clientsTable.name);",
    );
    expect(written).toContain("constructor(@Inject(DB) private readonly db: Db) {}");
    expect(written).toContain('import { DB } from "#src/database"');
    expect(written).toContain('import { clientsTable, type Db } from "@repo/db"');
    expect(readFile(PATH, written).flows?.[0]?.outline[0]).toMatchObject({
      kind: "step",
      database: { operation: "list" },
    });
  });

  it("refuses a route that already does something", () => {
    expect(
      made({
        kind: "route-read",
        route: "GET /clients/other",
        table: "clientsTable",
        columns: COLS,
      }),
    ).toMatchObject({
      refused: expect.any(String),
    });
    expect(
      made({ kind: "route-read", route: "GET /nowhere", table: "clientsTable", columns: COLS }),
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

  it("adds the five routes of a table, all behind the key, reading and writing only what is safe", () => {
    const empty = `import { Controller } from "@nestjs/common";

@Controller("sites")
export class SitesController {}
`;
    const written = made(
      {
        kind: "route-new",
        method: "GET",
        path: "sites",
        table: "sitesTable",
        columns: COLS,
        crud: true,
      },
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
    expect(written.match(/@ForKey\(\)/g)).toHaveLength(5);
    // A secret column is never read nor written, the key is never written, a stranger is refused.
    expect(written).not.toMatch(/\.select\(\)|\.returning\(\)/);
    expect(written).toContain(
      "select({ id: sitesTable.id, name: sitesTable.name, email: sitesTable.email })",
    );
    expect(written).toContain('const accepted: string[] = ["name", "email"];');
    expect(written).toContain('Pick<typeof sitesTable.$inferInsert, "name" | "email">');
    expect(written).toContain("throw new BadRequestException(`Unknown field: ${unknown.join(");
    expect(written).not.toContain("passwordHash");
    expect(written).toContain("import {");
    expect(written).toContain('import { ForKey } from "#src/apps/api-key.guard"');
    expect(written).toContain("constructor(@Inject(DB) private readonly db: Db) {}");
    expect(readFile(PATH, written).flows?.[0]?.outline[0]).toMatchObject({
      database: { operation: "list" },
    });
  });
});

describe("the blocks of a route", () => {
  const WITH = `import { Body, Controller, Get, Param, Patch } from "@nestjs/common";
import { clientsTable, Db } from "@repo/db";

@Controller("clients")
export class ClientsController {
  constructor(private readonly db: Db) {}

  @Get(":id")
  async read(@Param("id") id: string) {
    const first = 1;
    return { first };
  }

  @Patch(":id")
  async change(@Param("id") id: string, @Body() body: object) {
    return body;
  }
}
`;
  const blocks = (text: string, route: string) =>
    readFile(PATH, text).flows?.find((flow) => flow.name === route)?.outline;

  it("adds a list first, and reads it again as a query of the route", () => {
    const written = made(
      {
        kind: "route-block-add",
        route: "GET /clients/:id",
        place: "first",
        block: { does: "list", table: "clientsTable", columns: PLAIN, orderBy: "name" },
      },
      WITH,
    ) as string;
    expect(written).toContain(
      "const rows = await this.db.select().from(clientsTable).orderBy(clientsTable.name);",
    );
    expect(blocks(written, "GET /clients/:id")?.[0]).toMatchObject({
      kind: "step",
      database: { operation: "list" },
    });
  });

  it("adds a read of the row of :id last, before the return, with eq imported", () => {
    const written = made(
      {
        kind: "route-block-add",
        route: "GET /clients/:id",
        place: "last",
        block: { does: "read", table: "clientsTable", columns: PLAIN },
      },
      WITH,
    ) as string;
    expect(written).toMatch(
      /const \[row\] = await this\.db\.select\(\)\.from\(clientsTable\)\.where\(eq\(clientsTable\.id, id\)\)\.limit\(1\);\n\s+return \{ first \};/,
    );
    expect(written).toContain('import { eq } from "drizzle-orm"');
  });

  it("makes an empty route answer with what its block reads", () => {
    const written = made({
      kind: "route-block-add",
      route: "GET /clients",
      place: "last",
      block: { does: "list", table: "clientsTable", columns: PLAIN },
    }) as string;
    expect(written).toMatch(
      /const rows = await this\.db\.select\(\)\.from\(clientsTable\);\n\s+return rows;/,
    );
  });

  it("writes with the body and the id, and refuses what the route lacks", () => {
    const after = blocks(WITH, "PATCH /clients/:id");
    expect(after).toBeDefined();
    const update = made(
      {
        kind: "route-block-add",
        route: "PATCH /clients/:id",
        place: "first",
        block: { does: "update", table: "clientsTable", columns: PLAIN },
      },
      WITH,
    ) as string;
    expect(update).toContain(
      "await this.db.update(clientsTable).set({ name: body.name }).where(eq(clientsTable.id, id));",
    );
    expect(
      made(
        {
          kind: "route-block-add",
          route: "GET /clients/:id",
          place: "first",
          block: { does: "insert", table: "clientsTable", columns: PLAIN },
        },
        WITH,
      ),
    ).toEqual({ refused: expect.stringContaining("@Body() body") });
    expect(
      made(
        {
          kind: "route-block-add",
          route: "GET /clients/:id",
          place: "first",
          block: { does: "launch", workflow: "ShipWorkflow" },
        },
        WITH,
      ),
    ).toEqual({ refused: expect.stringContaining("workflows") });
  });

  it("adds a block after a part, and nothing after a return", () => {
    const text = WITH.replace(
      "const first = 1;",
      "const rows = await this.db.select().from(clientsTable);",
    ).replace("return { first };", "return rows;");
    const outline = readFile(PATH, text).flows?.find((flow) => flow.name === "GET /clients/:id")
      ?.outline as { at: { from: number } }[];
    const [step, end] = outline;
    const written = made(
      {
        kind: "route-block-add",
        route: "GET /clients/:id",
        place: { after: step?.at.from as number },
        block: { does: "read", table: "ordersTable", columns: PLAIN },
      },
      text,
    ) as string;
    expect(written).toMatch(
      /clientsTable\);\n\s+const \[row\] = await this\.db\.select\(\)\.from\(ordersTable\)/,
    );
    expect(
      made(
        {
          kind: "route-block-add",
          route: "GET /clients/:id",
          place: { after: end?.at.from as number },
          block: { does: "list", table: "ordersTable", columns: PLAIN },
        },
        text,
      ),
    ).toHaveProperty("refused");
  });

  it("changes the table of a block keeping its name, and takes a block off", () => {
    const text = WITH.replace(
      "const first = 1;",
      "const rows = await this.db.select().from(clientsTable);",
    ).replace("return { first };", "return rows;");
    const at = readFile(PATH, text).flows?.find((flow) => flow.name === "GET /clients/:id")
      ?.outline[0]?.at.from as number;
    const set = made(
      {
        kind: "route-block-set",
        route: "GET /clients/:id",
        at,
        block: { does: "list", table: "ordersTable", columns: DATED, orderBy: "date" },
      },
      text,
    ) as string;
    expect(set).toContain(
      "const rows = await this.db.select().from(ordersTable).orderBy(ordersTable.date);",
    );
    const removed = made(
      { kind: "route-block-remove", route: "GET /clients/:id", at },
      text,
    ) as string;
    expect(removed).not.toContain("const rows");
    expect(removed).toContain("return rows;");
  });
});

describe("the inputs and the responses of a route", () => {
  const DOCUMENTED = `import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse, ApiQuery } from "@nestjs/swagger";

@Controller("clients")
export class ClientsController {
  @Get()
  @ApiQuery({ name: "limit", description: "Par page", required: false })
  @ApiOkResponse({ description: "Les clients", schema: { example: [] } })
  async list() {
    return [];
  }
}
`;
  const docOf = (text: string) => readFile(PATH, text).flows?.[0]?.doc;

  it("documents a query and a response a route has none for", () => {
    const written = made(
      {
        kind: "route-doc-item",
        route: "GET /clients",
        input: { name: "offset", in: "query" },
        description: "Départ",
      },
      DOCUMENTED,
    ) as string;
    const more = made(
      { kind: "route-doc-item", route: "GET /clients", response: 404, description: "Aucun client" },
      written,
    ) as string;
    expect(more).toContain('@ApiQuery({ name: "offset", required: false, description: "Départ" })');
    expect(more).toContain('@ApiResponse({ status: 404, description: "Aucun client" })');
    expect(docOf(more)?.inputs.map((input) => input.name)).toEqual(["limit", "offset"]);
    expect(docOf(more)?.responses.map((response) => response.status)).toEqual([200, 404]);
  });

  it("changes a description in place, even of a short form, and keeps the example", () => {
    const written = made(
      { kind: "route-doc-item", route: "GET /clients", response: 200, description: "La liste" },
      DOCUMENTED,
    ) as string;
    expect(written).toContain('description: "La liste", schema: { example: [] }');
    const query = made(
      {
        kind: "route-doc-item",
        route: "GET /clients",
        input: { name: "limit", in: "query" },
        description: "Nombre",
      },
      written,
    ) as string;
    expect(docOf(query)?.inputs[0]?.description).toBe("Nombre");
  });

  it("takes a description off, and a whole decorator off", () => {
    const none = made(
      {
        kind: "route-doc-item",
        route: "GET /clients",
        input: { name: "limit", in: "query" },
        description: "",
      },
      DOCUMENTED,
    ) as string;
    expect(none).toContain('@ApiQuery({ name: "limit", required: false })');
    const gone = made(
      {
        kind: "route-doc-item",
        route: "GET /clients",
        input: { name: "limit", in: "query" },
        remove: true,
      },
      DOCUMENTED,
    ) as string;
    expect(gone).not.toContain("ApiQuery({");
    expect(routesOf(gone)).toEqual(["GET /clients"]);
  });
});

describe("a new route that does one thing to a table", () => {
  it("writes the route that updates a row, with its summary, its guard and its imports", () => {
    const written = made({
      kind: "route-new",
      method: "PATCH",
      path: "orders",
      table: "ordersTable",
      columns: COLS,
      does: "update",
      summary: "Modifier une commande",
    }) as string;
    expect(written).toContain('@ApiOperation({ summary: "Modifier une commande" })');
    expect(written).toContain('@Patch("orders/:id")');
    expect(written).toContain("@ForKey()");
    expect(written).toContain('import { ApiOperation } from "@nestjs/swagger"');
    expect(written).toContain('import { eq } from "drizzle-orm"');
    expect(routesOf(written)).toContain("PATCH /clients/orders/:id");
    expect(written.match(/@Get|@Post|@Delete/g)).toHaveLength(2);
  });
});

describe("changing a block the route reads from", () => {
  it("refuses a block of another shape, but allows one of the same", () => {
    const text = `import { Controller, Get, Param, NotFoundException } from "@nestjs/common";
import { clientsTable, Db } from "@repo/db";

@Controller("clients")
export class ClientsController {
  constructor(private readonly db: Db) {}

  @Get(":id")
  async read(@Param("id") id: string) {
    const [row] = await this.db.select().from(clientsTable).limit(1);
    if (!row) throw new NotFoundException();
    return row;
  }
}
`;
    const at = readFile(PATH, text).flows?.[0]?.outline[0]?.at.from as number;
    const set = (does: "list" | "read" | "delete") =>
      made(
        {
          kind: "route-block-set",
          route: "GET /clients/:id",
          at,
          block: { does, table: "ordersTable", columns: PLAIN },
        },
        text,
      );
    expect(set("list")).toHaveProperty("refused");
    expect(set("delete")).toHaveProperty("refused");
    expect(set("read")).toContain("const [row] = await this.db.select().from(ordersTable)");
  });
});

describe("what a new route is asked", () => {
  it("takes the access and the status of its answer", () => {
    const written = made({
      kind: "route-new",
      method: "POST",
      path: "orders",
      table: "ordersTable",
      columns: [{ name: "id", primaryKey: true }, { name: "label" }],
      does: "insert",
      access: "public",
      status: 200,
    }) as string;
    expect(written).toContain("@HttpCode(200)");
    expect(written).not.toContain("@ForKey()");
    expect(written).toContain(
      'import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Post } from "@nestjs/common"',
    );
    const keyed = made({
      kind: "route-new",
      method: "GET",
      path: "orders",
      table: "ordersTable",
      columns: COLS,
      does: "list",
      access: "key",
    }) as string;
    expect(keyed).toMatch(/@ForKey\(\)\n\s+@Get\("orders"\)/);
  });

  it("guards the five routes of a table as asked, by key, by signed-in user with roles, or not at all", () => {
    const base = {
      kind: "route-new",
      method: "GET",
      path: "orders",
      table: "ordersTable",
      columns: COLS,
      crud: true,
    } as const;
    const user = made({ ...base, access: "user", roles: ["admin", "staff"] }) as string;
    expect(user.match(/@ForUser\(\{ roles: \["admin", "staff"\] \}\)/g)).toHaveLength(5);
    expect(user).not.toContain("@ForKey()");
    expect(user).toContain('import { ForUser } from "#src/apps/user.guard"');
    expect((made({ ...base, access: "user" }) as string).match(/@ForUser\(\)/g)).toHaveLength(5);
    expect((made({ ...base, access: "key" }) as string).match(/@ForKey\(\)/g)).toHaveLength(5);
    // Public is a choice, and the editor refuses it on a table that holds secrets.
    expect(made({ ...base, access: "public" })).toHaveProperty("refused");
    // Left alone, the key of the API guards all five.
    expect((made(base) as string).match(/@ForKey\(\)/g)).toHaveLength(5);
    // A table with no secret column may be public.
    const plain = [{ name: "id", primaryKey: true }, { name: "label" }];
    const clear = made({ ...base, columns: plain, access: "public" }) as string;
    expect(clear).not.toContain("@ForKey()");
    expect(clear).toContain(".select().from(ordersTable)");
    // A route on a table without its columns is refused, not guessed.
    const { columns: _columns, ...blind } = base;
    expect(made(blind)).toHaveProperty("refused");
  });

  it("replaces the guard of a route that has a summary, and keeps an :id of an empty route", () => {
    const base = {
      kind: "route-new",
      method: "POST",
      path: "orders",
      table: "ordersTable",
      columns: COLS,
      does: "insert",
      summary: "Add",
    } as const;
    const open = made({
      ...base,
      columns: [{ name: "id", primaryKey: true }, { name: "label" }],
      access: "public",
    }) as string;
    expect(open).toContain("@ApiOperation");
    expect(open).not.toContain("@ForKey()");
    const user = made({ ...base, access: "user" }) as string;
    expect(user).toContain("@ForUser()");
    expect(user).not.toContain("@ForKey()");
    expect(
      made({ kind: "route-new", method: "GET", path: "orders/:id", access: "public" }) as string,
    ).toContain('@Get("orders/:id")');
  });

  it("refuses a method the work does not answer to, a table with no work, a base under another name", () => {
    expect(
      made({
        kind: "route-new",
        method: "POST",
        path: "orders",
        table: "ordersTable",
        columns: COLS,
        does: "list",
      }),
    ).toHaveProperty("refused");
    expect(
      made({ kind: "route-new", method: "GET", path: "orders", table: "ordersTable" }),
    ).toHaveProperty("refused");
    const other = CONTROLLER.replace(
      "export class ClientsController {",
      "export class ClientsController {\n  constructor(private readonly database: Db) {}\n",
    );
    expect(
      made(
        {
          kind: "route-new",
          method: "GET",
          path: "orders",
          table: "ordersTable",
          columns: COLS,
          does: "list",
        },
        other,
      ),
    ).toHaveProperty("refused");
  });

  it("does not repeat :id of a path that has it", () => {
    const written = made({
      kind: "route-new",
      method: "DELETE",
      path: "orders/:id",
      table: "ordersTable",
      columns: COLS,
      does: "delete",
    }) as string;
    expect(written).toContain('@Delete("orders/:id")');
  });
});

describe("a controller that imports Db as a type", () => {
  it("adds the table beside it and keeps Db a type, as isolatedModules wants", () => {
    const typed = CONTROLLER.replace(
      /import \{[^}]*\} from "@repo\/db";/,
      'import { type Db, clientsTable } from "@repo/db";',
    );
    const written = made(
      {
        kind: "route-new",
        method: "GET",
        path: "orders",
        table: "ordersTable",
        columns: COLS,
        crud: true,
      },
      typed,
    ) as string;
    expect(written).toMatch(
      /import \{[^}]*\btype Db\b[^}]*\bordersTable\b[^}]*\} from "@repo\/db"/s,
    );
    expect(written.match(/\bDb\b/g)?.filter(Boolean).length).toBeGreaterThan(0);
    expect(written.match(/type Db/g)).toHaveLength(1);
  });
});

const SECRET_HOLDER = `import { Body, Controller, Patch } from "@nestjs/common";
import { clientsTable, Db } from "@repo/db";

@Controller("clients")
export class ClientsController {
  constructor(private readonly db: Db) {}

  @Patch(":id")
  async change(@Body() body: object) {
    return body;
  }
}
`;

describe("the blocks of a table that holds secrets", () => {
  it("reads without them, writes field by field, and asks for the columns", () => {
    const at = (does: "list" | "insert", text = SECRET_HOLDER) =>
      made(
        {
          kind: "route-block-add",
          route: "PATCH /clients/:id",
          place: "first",
          block: { does, table: "clientsTable", columns: COLS },
        },
        text,
      ) as string;
    expect(at("list")).toContain(
      "this.db.select({ id: clientsTable.id, name: clientsTable.name, email: clientsTable.email }).from(clientsTable)",
    );
    expect(at("insert")).toContain("values({ name: body.name, email: body.email })");
    expect(at("insert")).not.toContain("passwordHash");
    expect(
      made(
        {
          kind: "route-block-add",
          route: "PATCH /clients/:id",
          place: "first",
          block: { does: "list", table: "clientsTable" },
        },
        SECRET_HOLDER,
      ),
    ).toHaveProperty("refused");
  });
});

describe("what a route on a table leaks through its order or its columns", () => {
  const SECRETS = [
    { name: "id", primaryKey: true },
    { name: "email" },
    { name: "passwordHash", secret: true },
  ];
  it("does not put a list in the order of a secret column, nor of one that is not there", () => {
    const block = (orderBy: string) =>
      made(
        {
          kind: "route-block-add",
          route: "PATCH /clients/:id",
          place: "first",
          block: { does: "list", table: "clientsTable", columns: SECRETS, orderBy },
        },
        SECRET_HOLDER,
      );
    expect(block("passwordHash")).toHaveProperty("refused");
    expect(block("nope")).toHaveProperty("refused");
    expect(block("email")).toContain(".orderBy(clientsTable.email)");
    expect(
      made({
        kind: "route-read",
        route: "PATCH /clients/:id",
        table: "clientsTable",
        columns: SECRETS,
        orderBy: "passwordHash",
      }),
    ).toHaveProperty("refused");
  });

  it("has nothing to give back when every column is secret", () => {
    const edit = {
      kind: "route-new",
      method: "GET",
      path: "vault",
      table: "vaultTable",
      crud: true,
      columns: [{ name: "token", secret: true }],
    } satisfies ControllerEdit;
    expect(made(edit)).toHaveProperty("refused");
    expect(made({ ...edit, crud: undefined, does: "list" })).toHaveProperty("refused");
  });
});

describe("the parts of a route, moved as those of a workflow are", () => {
  const TWO = `import { Controller, Get, Inject } from "@nestjs/common";
import { type Db, clientsTable } from "@repo/db";
import { DB } from "#src/database";

@Controller("clients")
export class ClientsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list() {
    const first = await this.db.select().from(clientsTable);
    const second = await this.db.select().from(clientsTable);
    return { first, second };
  }
}
`;
  const done = (edit: Edit, text: string) => {
    const result = editWorkflow(PATH, text, edit);
    return "refused" in result ? { refused: result.refused } : applyChanges(text, result.changes);
  };
  // A part is told by the variable its statement declares.
  const partsOf = (text: string) =>
    readFile(PATH, text).flows?.[0]?.outline.map(
      (node) => /^const (\w+)/.exec(text.slice(node.at.from, node.at.to))?.[1] ?? node.kind,
    );
  const routeAt = (text: string) => readFile(PATH, text).flows?.[0]?.at.from as number;
  const place = (text: string, name: string) =>
    readFile(PATH, text).flows?.[0]?.outline.find((node) =>
      text.slice(node.at.from, node.at.to).startsWith(`const ${name}`),
    )?.at.from as number;

  it("moves a part first, wraps parts in a try and takes the block off", () => {
    expect(partsOf(TWO)).toEqual(["first", "second", "return"]);
    const moved = done(
      { kind: "move", at: place(TWO, "second"), place: { first: "run", route: routeAt(TWO) } },
      TWO,
    ) as string;
    expect(place(TWO, "second")).toBeTypeOf("number");
    expect((moved as { refused?: string }).refused).toBeUndefined();
    expect(partsOf(moved)).toEqual(["second", "first", "return"]);
    // What follows reads their results: the rule of the workflows holds here too.
    expect(
      done({ kind: "wrap", at: place(TWO, "first"), last: place(TWO, "second"), in: "try" }, TWO),
    ).toHaveProperty("refused");
    const alone = TWO.replace("return { first, second };", "return [];");
    const wrapped = done(
      { kind: "wrap", at: place(alone, "first"), last: place(alone, "second"), in: "try" },
      alone,
    ) as string;
    expect((wrapped as { refused?: string }).refused).toBeUndefined();
    expect(wrapped).toContain("try {");
    expect(partsOf(wrapped)).toEqual(["try", "return"]);
    expect(routesOf(wrapped)).toEqual(["GET /clients"]);
  });

  it("takes a part off, as the drawer does", () => {
    const alone = TWO.replace("return { first, second };", "return [];");
    const gone = done({ kind: "remove", at: place(alone, "first") }, alone) as string;
    expect(partsOf(gone)).toEqual(["second", "return"]);
    // A block the route returns is taken off with its return, as « delete the block » did.
    const read = TWO.replace(
      "    const second = await this.db.select().from(clientsTable);\n",
      "",
    ).replace("return { first, second };", "return first;");
    const empty = done({ kind: "remove", at: place(read, "first") }, read) as string;
    expect(empty).not.toContain("const first");
    expect(routesOf(gone)).toEqual(["GET /clients"]);
  });

  it("refuses to move a part that something after it reads, before what it reads", () => {
    const reads = TWO.replace(
      "from(clientsTable);\n    return",
      "from(clientsTable);\n    const both = [first, second];\n    return",
    );
    const text = reads.replace(
      "select().from(clientsTable);\n    const both",
      "select().from(clientsTable);\n    const both",
    );
    expect(
      made(
        { kind: "move", at: place(text, "first"), place: { after: place(text, "both") } } as never,
        text,
      ),
    ).toHaveProperty("refused");
  });
});

describe("the query of a block of a route, edited as the one of a step is", () => {
  const BLOCK = `import { Controller, Get, Inject } from "@nestjs/common";
import { type Db, clientsTable } from "@repo/db";
import { DB } from "#src/database";

@Controller("clients")
export class ClientsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list() {
    const rows = await this.db.select().from(clientsTable).orderBy(clientsTable.name);
    return rows;
  }
}
`;
  const stepAt = (text: string) =>
    readFile(PATH, text).flows?.[0]?.outline.find((node) => node.kind === "step")?.at
      .from as number;
  const edit = (change: Edit) => {
    const result = editWorkflow(PATH, BLOCK, change);
    return "refused" in result ? { refused: result.refused } : applyChanges(BLOCK, result.changes);
  };
  it("changes the limit and the kept columns where they are written", () => {
    const at = stepAt(BLOCK);
    expect(edit({ kind: "limit", at, limit: 10 } as Edit)).toContain(".limit(10)");
    const kept = edit({ kind: "kept", at, columns: ["id", "name"] } as Edit);
    expect(kept).toMatch(/select\(\{\s+id: clientsTable\.id,\s+name: clientsTable\.name,\s+\}\)/);
  });
  it("never lets an edit of the query read or write a secret column of its table", () => {
    const elements: KnownElement[] = [
      {
        kind: "table",
        path: "packages/db/src/tables/clients.table.ts",
        declaredAs: "clientsTable",
        columns: [
          { name: "id" },
          { name: "name" },
          { name: "passwordHash", private: true as const },
        ],
      },
    ];
    const at = stepAt(BLOCK);
    const run = (change: Edit) => editWorkflow(PATH, BLOCK, change, elements);
    // Reading the secret column, or going back to every column, is refused.
    expect(run({ kind: "kept", at, columns: ["id", "passwordHash"] } as Edit)).toEqual({
      refused: expect.stringContaining("secret column"),
    });
    // The other ways to the same column are shut too: a join, every column of the table.
    const joined = BLOCK.replace(
      "this.db.select().from(clientsTable)",
      "this.db.select().from(ordersTable).innerJoin(clientsTable, eq(ordersTable.id, clientsTable.id))",
    );
    expect(uses(PATH, joined, elements).length).toBeGreaterThan(0);
    const spread = BLOCK.replace("select()", "select(getTableColumns(clientsTable))");
    expect(uses(PATH, spread, elements).length).toBeGreaterThan(0);
    const bare = BLOCK.replace(
      "select().from(clientsTable)",
      "update(ordersTable).set({}).returning()",
    );
    expect(uses(PATH, bare, elements).length).toBeGreaterThan(0);
    expect(uses(PATH, BLOCK, [])).toEqual([]);
    // What does not add a use of it is not.
    expect(run({ kind: "limit", at, limit: 10 } as Edit)).toHaveProperty("changes");
    expect(run({ kind: "kept", at, columns: ["id", "name"] } as Edit)).toHaveProperty("changes");
  });
  it("renames the variable a query keeps its rows in, with what reads it", () => {
    const renamed = edit({ kind: "rename", at: stepAt(BLOCK), name: "clients" }) as string;
    expect(renamed).toContain("const clients = await this.db.select()");
    expect(renamed).toContain("return clients;");
    expect(edit({ kind: "rename", at: stepAt(BLOCK), name: "no way" })).toHaveProperty("refused");
  });
  it("throws a 404 when a read finds no row, reads it back, and takes it off", () => {
    const ONE = `import { Controller, Get, Inject, Param } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { type Db, clientsTable } from "@repo/db";
import { DB } from "#src/database";

@Controller("clients")
export class ClientsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get(":id")
  async one(@Param("id") id: string) {
    const [row] = await this.db.select().from(clientsTable).where(eq(clientsTable.id, id)).limit(1);
    return row;
  }
}
`;
    const at = (text: string) =>
      readFile(PATH, text).flows?.[0]?.outline.find((node) => node.kind === "step")?.at
        .from as number;
    const done = editWorkflow(PATH, ONE, {
      kind: "no-row",
      at: at(ONE),
      fail: { status: 404, message: "Client not found" },
    });
    const written = "changes" in done ? applyChanges(ONE, done.changes) : done.refused;
    expect(written).toContain('throw new WorkflowError(404, "Client not found");');
    expect(written).toContain('import { WorkflowError } from "@repo/workflow"');
    // The chart reads it as a setting of the block, not as a block of its own.
    const outline = readFile(PATH, written).flows?.[0]?.outline;
    expect(outline?.map((node) => node.kind)).toEqual(["step", "return"]);
    expect(outline?.[0]).toMatchObject({
      database: { noRow: { status: 404, message: "Client not found" } },
    });
    const back = editWorkflow(PATH, written, { kind: "no-row", at: at(written), fail: undefined });
    expect("changes" in back && applyChanges(written, back.changes)).not.toContain("WorkflowError");
  });
});

describe("the conditions and loops of a route, added as those of a workflow are", () => {
  it("writes an If after a block of a route", () => {
    const text = `import { Controller, Get, Inject } from "@nestjs/common";
import { type Db, clientsTable } from "@repo/db";
import { DB } from "#src/database";

@Controller("clients")
export class ClientsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  async list() {
    const rows = await this.db.select().from(clientsTable);
    return rows;
  }
}
`;
    const path = "apps/api/src/clients/clients.controller.ts";
    const at = readFile(path, text).flows?.[0]?.outline[0]?.at.from ?? -1;
    const result = editWorkflow(path, text, {
      kind: "insert",
      place: { after: at },
      part: { kind: "if", condition: "rows.length === 0" },
    });
    expect("changes" in result && applyChanges(text, result.changes)).toContain(
      "if (rows.length === 0)",
    );
  });
});

describe("what names a table with secret columns in a route", () => {
  const elements: KnownElement[] = [
    {
      kind: "table",
      path: "packages/db/src/tables/clients.table.ts",
      declaredAs: "clientsTable",
      columns: [{ name: "id" }, { name: "passwordHash", private: true as const }],
    },
  ];
  const method = (body: string) => `@Get()\nasync list() {\n${body}\n}`;
  const wrap = (body: string) =>
    `import { Controller, Get } from "@nestjs/common";\n@Controller("c")\nexport class C {\n${method(body)}\n}\n`;
  it.each([
    ["relational query", "return this.db.query.clientsTable.findMany();"],
    ["a select written apart", "return this.db.select ( /* all */ ).from(clientsTable);"],
    ["a distinct select", "return this.db.selectDistinct().from(clientsTable);"],
  ])("sees %s", (_name, body) => {
    expect(uses(PATH, wrap(body), elements).length).toBeGreaterThan(0);
  });
  it("lets the blocks of the menu through", () => {
    const body =
      "const rows = await this.db.select({ id: clientsTable.id }).from(clientsTable);\nreturn rows;";
    expect(uses(PATH, wrap(body), elements)).toEqual([]);
  });
});

describe("the totals and the upsert of a route, written as a workflow's are", () => {
  it("counts the rows of a table and answers with the count", () => {
    const written = made({
      kind: "route-block-add",
      route: "GET /clients",
      place: "last",
      block: { does: "count", table: "clientsTable", columns: PLAIN },
    }) as string;
    expect(written).toContain(
      "const [row] = await this.db.select({ count: count() }).from(clientsTable);",
    );
    expect(written).toContain("return row;");
    expect(written).toContain('import { count } from "drizzle-orm"');
  });

  it("adds up a column, and refuses a secret one", () => {
    const sum = (column: string) =>
      editWorkflow(PATH, CONTROLLER, {
        kind: "route-block-add",
        route: "GET /clients",
        place: "last",
        block: { does: "sum", table: "clientsTable", column, columns: COLS },
      });
    const done = sum("name");
    expect("changes" in done && applyChanges(CONTROLLER, done.changes)).toContain(
      "sum(clientsTable.name).mapWith(Number)",
    );
    expect(sum("passwordHash")).toHaveProperty("refused");
  });

  it("upserts the row of :id with only the accepted fields", () => {
    const text = CONTROLLER.replace(
      "@Get()\n  async list() {",
      '@Put(":id")\n  async save(@Param("id") id: string, @Body() body: Record<string, unknown>) {',
    ).replace("{ Controller, Get }", "{ Body, Controller, Get, Param, Put }");
    const run = (route: string, source: string) =>
      editWorkflow(PATH, source, {
        kind: "route-block-add",
        route,
        place: "first",
        block: { does: "upsert", table: "clientsTable", columns: COLS },
      });
    const result = run("PUT /clients/:id", text);
    const code = "changes" in result ? applyChanges(text, result.changes) : result.refused;
    expect(code).toContain("values({ id: id, ...{ name: body.name, email: body.email } })");
    expect(code).toContain("set: { name: body.name, email: body.email }");
    expect(code).not.toContain("passwordHash");
    // Without :id no row could conflict: the block is refused.
    expect(run("GET /clients", CONTROLLER)).toHaveProperty("refused");
  });
  it("refuses a secret column even when the caller forgot to say it is one", () => {
    const elements: KnownElement[] = [
      {
        kind: "table",
        path: "packages/db/src/tables/clients.table.ts",
        declaredAs: "clientsTable",
        columns: [
          { name: "id" },
          { name: "name" },
          { name: "passwordHash", private: true as const },
        ],
      },
    ];
    const forgetful = [
      { name: "id", primaryKey: true },
      { name: "name" },
      { name: "passwordHash" },
    ];
    const sum = editWorkflow(
      PATH,
      CONTROLLER,
      {
        kind: "route-block-add",
        route: "GET /clients",
        place: "last",
        block: { does: "sum", table: "clientsTable", column: "passwordHash", columns: forgetful },
      },
      elements,
    );
    expect(sum).toEqual({ refused: expect.stringContaining("secret column") });
    const list = editWorkflow(
      PATH,
      CONTROLLER,
      {
        kind: "route-block-add",
        route: "GET /clients",
        place: "last",
        block: { does: "list", table: "clientsTable", columns: forgetful },
      },
      elements,
    );
    expect(list).toEqual({ refused: expect.stringContaining("secret column") });
  });
});

describe("a call of an address and a block of code in a route", () => {
  it("keeps the response of a call under its own name, and answers nothing of it", () => {
    const written = made({
      kind: "route-block-add",
      route: "GET /clients",
      place: "first",
      block: { does: "http", method: "GET", url: "https://example.com/ping" },
    }) as string;
    expect(written).toContain(
      'const response = await fetch("https://example.com/ping", { method: "GET" });',
    );
    expect(written).toContain("return [];");
    expect(written).not.toContain("this.db");
  });
  it("refuses a method that is not one", () => {
    expect(
      editWorkflow(PATH, CONTROLLER, {
        kind: "route-block-add",
        route: "GET /clients",
        place: "first",
        block: { does: "http", method: "get; evil()", url: "https://example.com" },
      }),
    ).toHaveProperty("refused");
  });
  it("writes a block of code as a statement of its own, which the chart draws", () => {
    const written = made({
      kind: "route-block-add",
      route: "GET /clients",
      place: "first",
      block: { does: "code" },
    }) as string;
    expect(written).toContain("const result = null; // Write the code of this block here.");
    expect(readFile(PATH, written).flows?.[0]?.outline[0]).toMatchObject({ kind: "code" });
  });
});

describe("the check after a query, read as a setting of its block only when it is one", () => {
  const route = (check: string) => `import { Controller, Get, Inject, Param } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { type Db, clientsTable } from "@repo/db";
import { DB } from "#src/database";

@Controller("clients")
export class ClientsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get(":id")
  async one(@Param("id") id: string) {
    const [row] = await this.db.select().from(clientsTable).where(eq(clientsTable.id, id)).limit(1);
    ${check}
    return row;
  }
}
`;
  const kinds = (text: string) => readFile(PATH, text).flows?.[0]?.outline.map((node) => node.kind);
  it("keeps a node of its own for an if that does not check the row of the query", () => {
    // Not a check of the row: it is not folded into the block of the query, whatever it is read as.
    for (const check of [
      "if (id === 'x') { throw new Error('no'); }",
      "if (!other) { throw new WorkflowError(404, 'x'); }",
    ]) {
      const found = kinds(route(check));
      expect(found).toHaveLength(3);
      expect(found?.[0]).toBe("step");
      expect(found?.[2]).toBe("return");
    }
  });
  it("folds the check of the row into its block", () => {
    expect(kinds(route("if (!row) { throw new WorkflowError(404, 'x'); }"))).toEqual([
      "step",
      "return",
    ]);
  });
  it("gives no row setting that would write a bare returning on a table with secrets", () => {
    const text = route("").replace(
      "const [row] = await this.db.select().from(clientsTable).where(eq(clientsTable.id, id)).limit(1);",
      "await this.db.update(clientsTable).set({ name: id }).where(eq(clientsTable.id, id));",
    );
    const elements: KnownElement[] = [
      {
        kind: "table",
        path: "packages/db/src/tables/clients.table.ts",
        declaredAs: "clientsTable",
        columns: [
          { name: "id" },
          { name: "name" },
          { name: "passwordHash", private: true as const },
        ],
      },
    ];
    const at = readFile(PATH, text).flows?.[0]?.outline[0]?.at.from as number;
    const edit: Edit = { kind: "no-row", at, fail: { status: 404, message: "none" } };
    expect(editWorkflow(PATH, text, edit, elements)).toEqual({
      refused: expect.stringContaining("secret column"),
    });
    // Without secrets, the same edit is written.
    expect(editWorkflow(PATH, text, edit, [])).toHaveProperty("changes");
  });
});
