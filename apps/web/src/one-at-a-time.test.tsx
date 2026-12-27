import "./styles.css";
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Repository } from "#src/api/generated/api.schemas";
import { setPreferences } from "#src/lib/preferences";
import { linkedRepository, project } from "#src/test-fixtures";
import { mockApi, openProblems, renderApp } from "#src/testing";

// A workflow whose runs go one at a time (ADR 0031, K19): the warning of one that would need it,
// and its setting, in the editor.

const HEAD = "4e1f0c2d3b5a69788796a5b4c3d2e1f001234567";
const PATH = "apps/api/src/rentals/workflows/book.workflow.ts";
const ON_EVENT = "apps/api/src/rentals/workflows/on-booked.workflow.ts";
const AT = { from: 0, to: 10, line: 1, endLine: 1 };

/** K19 of the third gardening test: read the bookings, decide, add one. */
const BOOK = `import { Inject } from "@nestjs/common";
import { bookingsTable, type Db } from "@repo/db";
import { Step, WorkflowError } from "@repo/workflow";
import { count, eq } from "drizzle-orm";
import { z } from "zod";

import { Workflow, type WorkflowRun } from "#src/workflows/workflow.decorator";
import { WORKFLOW_DB } from "#src/workflows/workflows.module";

const bookInput = z.object({ equipment_id: z.uuid(), name: z.string(), tags: z.array(z.string()) });

@Workflow({
  slug: "book",
  name: "Réserver",
  trigger: { type: "http" },
  route: { method: "POST", path: "/bookings" },
  input: bookInput,
})
export class BookWorkflow implements WorkflowRun {
  constructor(@Inject(WORKFLOW_DB) private readonly db: Db) {}

  async run(input: z.output<typeof bookInput>) {
    const booked = await this.booked(input.equipment_id);
    if (booked > 0) {
      throw new WorkflowError(409, "Déjà réservé");
    }
    await this.book(input.equipment_id);
  }

  @Step()
  async booked(id: string) {
    const [bookedRow] = await this.db
      .select({ count: count() })
      .from(bookingsTable)
      .where(eq(bookingsTable.equipment_id, id));
    return bookedRow?.count ?? 0;
  }

  @Step({ transactional: true })
  async book(id: string) {
    await this.db.insert(bookingsTable).values({ equipment_id: id });
  }
}
`;

const BOOKED = `import type { z } from "zod";

import { bookedEvent } from "#src/rentals/events/booked.event";
import { Workflow, type WorkflowRun } from "#src/workflows/workflow.decorator";

@Workflow({
  slug: "on-booked",
  trigger: { type: "event", event: bookedEvent.name },
  input: bookedEvent.schema,
})
export class OnBookedWorkflow implements WorkflowRun {
  async run(input: z.output<typeof bookedEvent.schema>) {}
}
`;

const ELEMENTS = [
  {
    kind: "table",
    path: "packages/db/src/tables/bookings.table.ts",
    at: AT,
    declaredAs: "bookingsTable",
    name: "bookings",
    columns: [{ name: "equipment_id", type: "uuid", at: AT }],
  },
  {
    kind: "event",
    path: "apps/api/src/rentals/events/booked.event.ts",
    at: AT,
    declaredAs: "bookedEvent",
    name: "rental.booked",
    fields: ["booking_id"],
    schema: { fields: [{ name: "booking_id", type: "text", code: "z.uuid()", at: AT }] },
  },
];

const repository: Repository = linkedRepository;

/** The entry file of the engine of the project, which a one-click fix reads before it imports. */
const ENGINE = "packages/workflow/src/index.ts";
const CURRENT_ENGINE = 'export { lock, Step, transaction } from "./steps";';
/** One made before `lock` and `transaction`. */
const OLD_ENGINE = 'export { emit, sleep, Step, waitFor } from "./steps";';

/** The code as the formatter last gave it back. */
let text: string;
/** What each file holds when the editor opens it. */
let contentOf: (path: string) => string;

beforeEach(() => {
  text = BOOK;
  contentOf = (path) => (path === PATH ? BOOK : path === ENGINE ? CURRENT_ENGINE : BOOKED);
  setPreferences({ editorView: "pile" });
});

mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
  http.put("*/projects/:projectId/repository/drafts", async ({ request }) => {
    const body = (await request.json()) as { path: string; content: string };
    return HttpResponse.json({
      branch: "main",
      path: body.path,
      content: body.content,
      base: HEAD,
      baseSha: "a".repeat(40),
      updatedAt: "2026-12-15T10:00:00.000Z",
    });
  }),
  // No draft of any file: a read falls back on the file of the branch.
  http.get("*/projects/:projectId/repository/drafts/file", () =>
    HttpResponse.json({ problem: "not_found" }, { status: 404 }),
  ),
  http.post("*/projects/:projectId/repository/format", async ({ request }) => {
    const { content } = (await request.json()) as { content: string };
    text = content;
    return HttpResponse.json({ content });
  }),
  http.get("*/projects/:projectId/repository/index", () =>
    HttpResponse.json({
      branch: "main",
      head: HEAD,
      truncated: false,
      problems: [
        // The branch has it too: said once, read again from what is typed.
        {
          severity: "warning",
          code: "read-then-write",
          key: "problem.newer",
          message: "De la branche",
          path: PATH,
        },
      ],
      elements: ELEMENTS,
    }),
  ),
  http.get("*/projects/:projectId/repository/tree", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    return HttpResponse.json({
      branch: "main",
      path,
      entries: [],
    });
  }),
  http.get("*/projects/:projectId/repository/file", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path")!;
    const content = contentOf(path);
    return HttpResponse.json({
      branch: "main",
      path,
      commit: HEAD,
      sha: "a".repeat(40),
      size: content.length,
      encoding: "utf-8",
      content,
    });
  }),
);

const open = (path = PATH) =>
  renderApp(`/projects/boutique/editor?path=${path}`, { keepPreferences: true });

/** As long as an edit may take under load: the writer, the formatter, the reading again. */
const SOON = { timeout: 5000 };

describe("a workflow whose runs go one at a time", () => {
  it("is no longer offered to a workflow that does not use it (ADR 0060)", async () => {
    const screen = await open();
    await screen.getByRole("tab", { name: "Réglages" }).click();
    expect(screen.getByRole("combobox", { name: "Un seul à la fois" }).query()).toBeNull();

    const list = await openProblems(screen);
    await expect
      .element(list.getByText("Deux demandes simultanées de book", { exact: false }))
      .toBeVisible();
  });

  it("mends the warning in one click: its parts in a block that waits for its turn on the field", async () => {
    const screen = await open();
    const list = await openProblems(screen);
    await list.getByRole("button", { name: "Faire attendre la seconde" }).click();

    await expect
      .poll(() => text, SOON)
      .toMatch(
        /await transaction\("save", async \(\) => \{\n\s+await lock\("equipments", input\.equipment_id\);\n\s+const booked = await this\.booked/,
      );
    expect(text).toMatch(
      /import \{[^}]*\block\b[^}]*\btransaction\b[^}]*\} from "@repo\/workflow";/,
    );
    // The warning goes with the wait it asked for.
    await expect
      .poll(
        () => screen.getByText("Deux demandes simultanées de book", { exact: false }).query(),
        SOON,
      )
      .toBeNull();
  });

  it("writes nothing when the engine of the project has no lock yet, and says to update it", async () => {
    contentOf = (path) => (path === PATH ? BOOK : path === ENGINE ? OLD_ENGINE : BOOKED);
    const screen = await open();
    const list = await openProblems(screen);
    await list.getByRole("button", { name: "Faire attendre la seconde" }).click();

    await expect
      .element(
        screen.getByText("Le moteur de ce projet n'a pas encore lock, transaction", {
          exact: false,
        }),
      )
      .toBeVisible();
    expect(text).toBe(BOOK);
  });

  it("offers its settings for a setting that names no field", async () => {
    contentOf = (path) =>
      path === PATH
        ? BOOK.replace("  input: bookInput,", '  oneAtATime: "ghost",\n  input: bookInput,')
        : BOOKED;
    const screen = await open();

    const list = await openProblems(screen);
    await expect
      .element(list.getByText(/^book fait passer ses runs un par un par ghost/))
      .toBeVisible();
    await list.getByRole("button", { name: "Ouvrir ses réglages" }).click();
    await expect.element(screen.getByRole("combobox", { name: "Un seul à la fois" })).toBeVisible();
  });

  it("stays editable for one that already uses it", async () => {
    contentOf = (path) =>
      path === PATH ? BOOK : BOOKED.replace("  input:", "  oneAtATime: true,\n  input:");
    const screen = await open(ON_EVENT);
    await screen.getByRole("tab", { name: "Réglages" }).click();
    const choice = screen.getByRole("combobox", { name: "Un seul à la fois" });
    await expect.element(choice).toHaveDisplayValue("Oui, pour tout le workflow");

    await choice.selectOptions("Oui, par booking_id");

    await expect.poll(() => text, SOON).toContain('oneAtATime: "booking_id",');

    // Back to "No": the code says nothing, and the card goes with the setting.
    await choice.selectOptions("Non, ils vont ensemble");
    await expect.poll(() => text, SOON).not.toContain("oneAtATime");
    await expect
      .poll(() => screen.getByRole("combobox", { name: "Un seul à la fois" }).query(), SOON)
      .toBeNull();
  });
});
