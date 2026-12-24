import { describe, expect, it } from "vitest";

import { applyChanges, editWorkflow } from "./edit";
import { indexProject, turnFields } from "./index";
import type { IndexedWorkflow } from "./types";

// What two requests get wrong together (ADR 0031, K19): a workflow reads a table, decides, then
// writes it. And the setting that has its runs go one at a time.

const PATH = "apps/api/src/rentals/workflows/book.workflow.ts";

const TABLES = `import { integer, snakeCase, text, uuid } from "drizzle-orm/pg-core";

export const equipmentTable = snakeCase.table("equipment", {
  id: uuid().primaryKey(),
  quantity: integer().notNull(),
  status: text().notNull(),
});

export const bookingsTable = snakeCase.table("bookings", {
  id: uuid().primaryKey().defaultRandom(),
  equipment_id: uuid().notNull(),
  quantity: integer().notNull(),
});

export const clientsTable = snakeCase.table("clients", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull(),
});
`;

/** The steps the workflows below call, as the editor writes them. */
const STEPS = `
  @Step()
  async equipment(id: string) {
    const [equipmentRow] = await this.db.select().from(equipmentTable).where(eq(equipmentTable.id, id)).limit(1);
    if (!equipmentRow) {
      throw new WorkflowError(404, "Matériel inconnu");
    }
    return equipmentRow;
  }

  @Step()
  async booked(id: string) {
    const [bookedRow] = await this.db.select({ total: sum(bookingsTable.quantity).mapWith(Number) }).from(bookingsTable).where(eq(bookingsTable.equipment_id, id));
    return bookedRow?.total ?? 0;
  }

  @Step()
  async overlapping(id: string, quantity: number) {
    const [overlapRow] = await this.db.select().from(bookingsTable).where(and(eq(bookingsTable.equipment_id, id), gt(bookingsTable.quantity, quantity))).limit(1);
    return overlapRow ?? null;
  }

  @Step()
  async eitherClient(email: string, name: string) {
    const [eitherRow] = await this.db.select().from(clientsTable).where(and(eq(clientsTable.name, name), or(eq(clientsTable.email, email), eq(clientsTable.name, "Ada")))).limit(1);
    return eitherRow ?? null;
  }

  @Step()
  async client(email: string) {
    const [clientRow] = await this.db.select().from(clientsTable).where(eq(clientsTable.email, email)).limit(1);
    return clientRow ?? null;
  }

  @Step()
  async named(name: string) {
    const [namedRow] = await this.db.select().from(clientsTable).where(eq(clientsTable.name, name)).limit(1);
    return namedRow ?? null;
  }

  @Step({ transactional: true })
  async book(id: string, quantity: number) {
    await this.db.insert(bookingsTable).values({ equipment_id: id, quantity });
  }

  @Step({ transactional: true })
  async register(email: string, name: string) {
    await this.db.insert(clientsTable).values({ email, name });
  }

  @Step({ transactional: true })
  async rent(id: string) {
    await this.db.update(equipmentTable).set({ status: "rented" }).where(eq(equipmentTable.id, id));
  }

  @Step({ transactional: true })
  async rentFree(id: string) {
    const [rentFreeRow] = await this.db.update(equipmentTable).set({ status: "rented" }).where(and(eq(equipmentTable.id, id), eq(equipmentTable.status, "free"))).returning();
    if (!rentFreeRow) {
      throw new WorkflowError(409, "Déjà loué");
    }
  }

  @Step({ attempts: 3 })
  async pay(quantity: number) {
    return httpRequest({ method: "POST", url: "https://payments.example/charges", body: { quantity } });
  }

  @Step()
  async left(quantity: number, total: number) {
    return quantity - total;
  }

  @Step({ transactional: true })
  async bookAtOnce(id: string, quantity: number) {
    const rows = await this.db.select().from(bookingsTable).where(eq(bookingsTable.equipment_id, id));
    if (rows.length >= 3) {
      throw new WorkflowError(409, "Complet");
    }
    await this.db.insert(bookingsTable).values({ equipment_id: id, quantity });
  }

  @Step()
  async checkFree(id: string) {
    const rows = await this.db.select().from(bookingsTable).where(eq(bookingsTable.equipment_id, id));
    if (rows.length > 0) {
      throw new WorkflowError(409, "Déjà réservé");
    }
  }
`;

const workflow = (
  run: string,
  {
    settings = "",
    trigger = '{ type: "http" }',
    input = "z.object({ id: z.uuid(), email: z.email(), quantity: z.int(), order: z.object({ id: z.uuid() }), tags: z.array(z.string()) })",
  } = {},
) => `import { Inject } from "@nestjs/common";
import { bookingsTable, clientsTable, type Db, equipmentTable } from "@repo/db";
import { Step, WorkflowError } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";
import { and, eq, gt, or, sum } from "drizzle-orm";
import { z } from "zod";

import { Workflow } from "#src/workflows/workflow.decorator";
import { WORKFLOW_DB } from "#src/workflows/workflows.module";

@Workflow({
  slug: "book",
  trigger: ${trigger},
  input: ${input},
  ${settings}
})
export class BookWorkflow {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: Input) {
${run}
  }
${STEPS}
}
`;

/** What the index says of the turns of the workflow, its place aside. */
function saidOf(run: string, options?: Parameters<typeof workflow>[1], path = PATH) {
  const { problems } = indexProject([
    { path: "packages/db/src/tables/rentals.table.ts", text: TABLES },
    { path, text: workflow(run, options) },
  ]);
  return problems
    .filter(({ code }) => code === "read-then-write" || code.startsWith("one-at-a-time"))
    .map(({ code, message }) => ({ code, message }));
}

const codesOf = (...args: Parameters<typeof saidOf>) => saidOf(...args).map(({ code }) => code);

/** K19 of the third gardening test, as it was built from the steps the editor offers. */
const BOOKING = `
    const equipment = await this.equipment(input.id);
    const booked = await this.booked(input.id);
    if (booked + input.quantity > equipment.quantity) {
      throw new WorkflowError(409, "Plus assez de matériel");
    }
    await this.book(input.id, input.quantity);`;

describe("a workflow that reads a table, decides, then writes it", () => {
  it("is warned about, with how to mend it in the code (K19)", () => {
    expect(saidOf(BOOKING)).toEqual([
      {
        code: "read-then-write",
        message:
          "Two requests to book at the same time can both succeed, and each add a row to bookings. To make the second one wait, put its steps in a Transaction block that starts with “Wait for its turn”.",
      },
    ]);
    // The place is the query that writes.
    const text = workflow(BOOKING);
    const { problems } = indexProject([{ path: PATH, text }]);
    const at = problems.find(({ code }) => code === "read-then-write")?.at;
    expect(text.slice(at?.from, at?.to)).toContain(".insert(bookingsTable)");
  });

  it("is not, once its runs go one at a time, or its code says so its own way", () => {
    for (const settings of ['oneAtATime: "id",', "oneAtATime: true,", "oneAtATime: BY,"]) {
      expect(codesOf(BOOKING, { settings }), settings).toEqual([]);
    }
    expect(codesOf(BOOKING, { settings: "oneAtATime: false," })).toEqual(["read-then-write"]);
  });

  it("is not, once it waits for its turn on the value that decides, in a transaction (ADR 0078)", () => {
    const locked = `
    await transaction("book", async () => {
      await lock("equipment", input.id);
      ${BOOKING.trim()}
    });`;
    expect(codesOf(BOOKING)).toEqual(["read-then-write"]);
    expect(codesOf(locked)).toEqual([]);
  });

  it("offers to mend it: its parts in a block that waits for its turn on the field of the table", () => {
    const text = workflow(BOOKING, {
      input: "z.object({ id: z.uuid(), equipment_id: z.uuid(), quantity: z.int() })",
    });
    const { problems } = indexProject([
      { path: "packages/db/src/tables/rentals.table.ts", text: TABLES },
      { path: PATH, text },
    ]);
    const fix = problems.find(({ code }) => code === "read-then-write")?.protect;
    // `id` is the key of a row of bookings, not what two requests have in common.
    expect(fix).toMatchObject({ scope: "equipments", value: "input.equipment_id" });
    // It starts at the first part of `run` and ends at the one that writes.
    expect(text.slice(fix?.at).startsWith("this.equipment(")).toBe(true);
    expect(text.slice(fix?.last).startsWith("this.book(")).toBe(true);
    // Applied, it wraps them and waits first, and the warning is gone.
    const result = editWorkflow(PATH, text, {
      kind: "wrap",
      at: fix?.at ?? 0,
      last: fix?.last,
      in: "transaction",
      key: "save",
      lock: { scope: fix?.scope ?? "", value: fix?.value ?? "" },
    });
    if ("refused" in result) throw new Error(result.refused);
    const mended = applyChanges(text, result.changes);
    expect(mended).toContain('await transaction("save", async () => {');
    expect(mended).toContain('await lock("equipments", input.equipment_id);');
    expect(mended).toContain(
      'import { lock, Step, transaction, WorkflowError } from "@repo/workflow";',
    );
    expect(
      indexProject([
        { path: "packages/db/src/tables/rentals.table.ts", text: TABLES },
        { path: PATH, text: mended },
      ]).problems.filter(({ code }) => code === "read-then-write"),
    ).toEqual([]);
  });

  it("offers no fix to one already in a transaction block: a block holds no other", () => {
    const inBlock = `
    await transaction("book", async () => {
      ${BOOKING.trim()}
    });`;
    const { problems } = indexProject([
      { path: "packages/db/src/tables/rentals.table.ts", text: TABLES },
      {
        path: PATH,
        text: workflow(inBlock, {
          input: "z.object({ id: z.uuid(), equipment_id: z.uuid(), quantity: z.int() })",
        }),
      },
    ]);
    // The reader may not warn of it at all; if it does, it offers no wrap that the writer refuses.
    const warned = problems.filter(({ code }) => code === "read-then-write");
    expect(warned.every(({ protect }) => protect === undefined)).toBe(true);
  });

  it("is, whatever way its decision is written", () => {
    for (const run of [
      // The write in the branch, and a value worked out before the condition.
      `const booked = await this.booked(input.id);
       const free = booked < 3;
       if (free) { await this.book(input.id, 1); }`,
      // By a step of code.
      `const booked = await this.booked(input.id);
       const left = await this.left(3, booked);
       if (left === 0) { throw new WorkflowError(409, "Complet"); }
       await this.book(input.id, 1);`,
      // The call in the condition.
      `if ((await this.booked(input.id)) >= 3) return { booked: false };
       await this.book(input.id, 1);`,
      // Decided by the step that reads, or all in one step: a transaction changes nothing to it.
      `await this.checkFree(input.id);
       await this.book(input.id, 1);`,
      "await this.bookAtOnce(input.id, 1);",
      // A status looked at, then changed.
      `const equipment = await this.equipment(input.id);
       if (equipment.status !== "free") { throw new WorkflowError(409, "Déjà loué"); }
       await this.rent(input.id);`,
    ]) {
      expect(codesOf(run), run).toEqual(["read-then-write"]);
    }
  });

  it("is not, where two requests do no harm together", () => {
    for (const run of [
      // Read it, 404 without it, change it: what is there stays there.
      `const equipment = await this.equipment(input.id);
       await this.rent(equipment.id);`,
      `const client = await this.client(input.email);
       if (client === null) { throw new WorkflowError(404, "Client inconnu"); }
       await this.register(client.name, "copie");`,
      // Decided on another table.
      `const equipment = await this.equipment(input.id);
       if (equipment.status !== "free") { throw new WorkflowError(409, "Déjà loué"); }
       await this.book(input.id, 1);`,
      // The update looks at the status again.
      `const equipment = await this.equipment(input.id);
       if (equipment.status !== "free") { throw new WorkflowError(409, "Déjà loué"); }
       await this.rentFree(input.id);`,
      // A condition that does not decide the write.
      `const booked = await this.booked(input.id);
       if (booked > 10) { await this.pay(1); }
       await this.book(input.id, 1);`,
      // What a service answers is not what the table holds.
      `const equipment = await this.equipment(input.id);
       const paid = await this.pay(equipment.quantity);
       if (paid.status !== 201) { throw new WorkflowError(402, "Refusé"); }
       await this.rent(input.id);`,
    ]) {
      expect(codesOf(run), run).toEqual([]);
    }
  });

  it("is not when no two rows share the column it looks for a row by; is told so otherwise", () => {
    const register = (read: string) => `
      const client = await this.${read};
      if (client) { throw new WorkflowError(409, "Déjà client"); }
      await this.register(input.email, "Ada");`;

    expect(saidOf(register("client(input.email)"))).toEqual([]);
    expect(saidOf(register('named("Ada")'))[0]?.message).toMatch(
      /Make name unique in the table, so that the database refuses the second\.$/,
    );
  });

  it("does not advise a unique column when the row is looked for by more than equality", () => {
    // A booking is refused if another overlaps it: an item is booked many times, so its id is not
    // unique, and no single column would let the database refuse the second.
    const book = `
      const overlap = await this.overlapping(input.id, input.quantity);
      if (overlap) { throw new WorkflowError(409, "Déjà réservé"); }
      await this.book(input.id, input.quantity);`;
    const [said] = saidOf(book);
    expect(said?.code).toBe("read-then-write");
    expect(said?.message).toContain("Wait for its turn");
    expect(said?.message).not.toContain("unique");
    // A group inside the `and` is not equality alone either: the unique email in it does not
    // answer the read, which is still told.
    const grouped = saidOf(`
      const client = await this.eitherClient(input.email, "Ada");
      if (client) { throw new WorkflowError(409, "Déjà client"); }
      await this.register(input.email, "Ada");`);
    expect(grouped.map(({ code }) => code)).toEqual(["read-then-write"]);
  });

  it("is not when an event starts it, nor in the old code kept for its runs", () => {
    expect(codesOf(BOOKING, { trigger: '{ type: "event", event: "rental.asked" }' })).toEqual([]);
    expect(codesOf(BOOKING, {}, PATH.replace(".workflow.ts", ".v1.workflow.ts"))).toEqual([]);
  });
});

describe("a workflow whose runs go one at a time", () => {
  it("is warned about when it goes by what is no field of its input", () => {
    const by = (oneAtATime: string, options = {}) =>
      codesOf(BOOKING, { settings: `oneAtATime: "${oneAtATime}",`, ...options });

    expect(by("id")).toEqual([]);
    expect(by("order.id")).toEqual([]);
    expect(saidOf(BOOKING, { settings: 'oneAtATime: "equipmentId",' })).toEqual([
      {
        code: "one-at-a-time-unknown-field",
        message:
          "book runs one at a time by equipmentId, which is not a field of its input: they all wait behind one another. Choose a field in its settings.",
      },
    ]);
    // An input the reader does not read says nothing.
    expect(by("equipmentId", { input: "bookingInput" })).toEqual([]);
  });

  it("can go by each field of its input that holds one value", () => {
    const { elements } = indexProject([{ path: PATH, text: workflow(BOOKING) }]);
    const found = elements.find(
      (element): element is IndexedWorkflow => element.kind === "workflow",
    );

    expect(turnFields(found?.input)).toEqual(["id", "email", "quantity", "order.id"]);
    expect(turnFields(undefined)).toEqual([]);
  });
});

describe("a workflow that locks a row before it decides", () => {
  /** A booking that locks its item, then counts what is booked, in the step that adds it. */
  const step = (body: string, settings = "{ transactional: true }") => `
  @Step(${settings})
  async bookLocked(id: string, quantity: number) {
${body}
  }
`;
  const LOCK = `    const [item] = await this.db.select().from(equipmentTable).where(eq(equipmentTable.id, id)).for("update");`;
  const COUNT = `    const rows = await this.db.select().from(bookingsTable).where(eq(bookingsTable.equipment_id, id));`;
  const DECIDE = `    if (rows.length >= 3) { throw new WorkflowError(409, "Complet"); }`;
  const ADD = `    await this.db.insert(bookingsTable).values({ equipment_id: id, quantity });`;

  const codesWith = (
    body: string,
    settings?: string,
    run = "await this.bookLocked(input.id, 1);",
  ) => {
    const text = workflow(run).replace(
      "export class BookWorkflow {",
      () => `export class BookWorkflow {${step(body, settings)}`,
    );
    return indexProject([
      { path: PATH, text },
      { path: "packages/db/src/schema.table.ts", text: TABLES },
    ])
      .problems.map(({ code }) => code)
      .filter((code) => code === "read-then-write");
  };
  const lines = (...each: string[]) => each.join("\n");

  it("is not told when the lock, the decision and the write are one transaction", () => {
    expect(codesWith(lines(LOCK, COUNT, DECIDE, ADD))).toEqual([]);
    expect(
      codesWith(lines(LOCK.replace('"update"', '"no key update"'), COUNT, DECIDE, ADD)),
    ).toEqual([]);
    // In a block of `run`, its steps are one transaction.
    expect(
      codesWith(
        lines(LOCK, COUNT, DECIDE, ADD),
        "",
        'await transaction("save", async () => { await this.bookLocked(input.id, 1); });',
      ),
    ).toEqual([]);
  });

  it("is still told when the lock keeps no second run waiting", () => {
    const told = ["read-then-write"];
    expect(codesWith(lines(COUNT, DECIDE, ADD))).toEqual(told);
    // Without a transaction, the lock is let go with its query.
    expect(codesWith(lines(LOCK, COUNT, DECIDE, ADD), "")).toEqual(told);
    // A shared lock lets the second read too.
    expect(codesWith(lines(LOCK.replace('"update"', '"share"'), COUNT, DECIDE, ADD))).toEqual(told);
    // Taken after the decision, or before nothing is decided again.
    expect(codesWith(lines(COUNT, DECIDE, LOCK, ADD))).toEqual(told);
    // The rows of the table added to: the one that is not there yet cannot be locked.
    const sameTable = LOCK.replaceAll("equipmentTable.id", "bookingsTable.equipment_id").replace(
      "from(equipmentTable)",
      "from(bookingsTable)",
    );
    expect(codesWith(lines(sameTable, COUNT, DECIDE, ADD))).toEqual(told);
  });

  it("is still told when what is decided was read before the lock, or a held row is skipped", () => {
    const told = ["read-then-write"];
    const unrelated = `    if (!item) { throw new WorkflowError(404, "Matériel inconnu"); }`;
    expect(codesWith(lines(COUNT, LOCK, DECIDE, ADD))).toEqual(told);
    expect(codesWith(lines(COUNT, DECIDE, LOCK, unrelated, ADD))).toEqual(told);
    // A second read under the lock does not take back what was decided on the first.
    const again = `    const same = await this.db.select().from(bookingsTable).where(eq(bookingsTable.id, id));`;
    const twice = `    if (same.length > 0) { throw new WorkflowError(409, "Déjà réservé"); }`;
    expect(codesWith(lines(COUNT, DECIDE, LOCK, again, twice, ADD))).toEqual(told);
    const skipping = LOCK.replace('.for("update")', '.for("update", { skipLocked: true })');
    expect(codesWith(lines(skipping, COUNT, DECIDE, ADD))).toEqual(told);
    // A value worked out of what is read under the lock is decided on just the same.
    const total = "    const booked = rows.length;";
    const full = `    if (booked >= 3) { throw new WorkflowError(409, "Complet"); }`;
    expect(codesWith(lines(LOCK, COUNT, total, full, ADD))).toEqual([]);
  });
});

describe("the fix of the warning on the row changed itself (G28)", () => {
  it("waits on `equipment_id` or `id` of the input when no column of the table is in it", () => {
    const run = `
    const equipment = await this.equipment(input.id);
    if (equipment.quantity < 1) {
      throw new WorkflowError(409, "Plus assez de matériel");
    }
    await this.rent(input.id);`;
    const { problems } = indexProject([
      { path: "packages/db/src/tables/rentals.table.ts", text: TABLES },
      { path: PATH, text: workflow(run) },
    ]);
    const [problem] = problems.filter(({ code }) => code === "read-then-write");
    expect(problem?.protect).toMatchObject({ value: "input.id" });
  });

  it("offers no fix when two texts of the input are columns of the table: the row at stake is not guessed", () => {
    // A student and a course, both uuids, both columns of the enrolments: a lock on the student
    // lets two requests for the last seat of a course both pass (campaign 4, the music school).
    const text = workflow(BOOKING, {
      input: "z.object({ id: z.uuid(), equipment_id: z.uuid(), quantity: z.int() })",
    });
    const tables = TABLES.replace(
      "  equipment_id: uuid().notNull(),\n  quantity: integer().notNull(),\n});\n\nexport const clientsTable",
      "  equipment_id: uuid().notNull(),\n  student_id: uuid(),\n  quantity: integer().notNull(),\n});\n\nexport const clientsTable",
    );
    const run = `
    const equipment = await this.equipment(input.equipment_id);
    const booked = await this.booked(input.equipment_id);
    if (booked + 1 > equipment.quantity) {
      throw new WorkflowError(409, "Complet");
    }
    await this.seat(input.student_id, input.equipment_id);`;
    const seats = workflow(run, {
      input: "z.object({ student_id: z.uuid(), equipment_id: z.uuid() })",
    }).replace(
      "  @Step()\n  async left(",
      "  @Step({ transactional: true })\n  async seat(student: string, id: string) {\n    await this.db.insert(bookingsTable).values({ student_id: student, equipment_id: id, quantity: 1 });\n  }\n\n  @Step()\n  async left(",
    );
    const { problems } = indexProject([
      { path: "packages/db/src/tables/rentals.table.ts", text: tables },
      { path: PATH, text: seats },
    ]);
    const warned = problems.find(({ code }) => code === "read-then-write");
    expect(warned).toBeDefined();
    expect(warned?.protect).toBeUndefined();
    // Where one text only is a column, the button stays.
    expect(
      indexProject([
        { path: "packages/db/src/tables/rentals.table.ts", text: TABLES },
        { path: PATH, text },
      ]).problems.find(({ code }) => code === "read-then-write")?.protect,
    ).toMatchObject({ value: "input.equipment_id" });
  });
});
