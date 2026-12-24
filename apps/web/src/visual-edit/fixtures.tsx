// The drawer of a part writes its settings in the code (ADR 0019, revised 2026-11-25): the writer
// changes the text where the part is, the API formats the file as its project does, and the
// editor takes it as typing: the views read it again, the draft is saved, Ctrl Z takes it back.
import "../styles.css";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, vi } from "vitest";

import { getListProjectsMockHandler } from "#src/api/generated/api.msw";
import type { Repository } from "#src/api/generated/api.schemas";
import { setPreferences } from "#src/lib/preferences";
import { linkedRepository, project } from "#src/test-fixtures";
import { mockApi, renderApp } from "#src/testing";

export const HEAD = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";
export const repository: Repository = {
  ...linkedRepository,
  workspace: { defaultBranch: "main", branches: [{ name: "main", head: HEAD }] },
};

export const SHIP_ORDER = "apps/api/src/orders/workflows/ship-order.workflow.ts";
export const TEXT = `import { emit, group, rollback, sleep, Step } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";

@Workflow({ slug: "ship-order", trigger: { type: "manual" } })
export class ShipOrderWorkflow {
  async run(input: { order_id: string }) {
    await group("shipping", async () => {
      try {
        await this.label();
        await sleep("1h", { key: "cool_down" });
      } catch {
        await rollback();
        await emit("shipping.failed", { order_id: input.order_id });
      }
    });
    if (input.order_id === "") {
      throw new WorkflowError(400, "No order");
    }
  }

  @Step({ attempts: 3 })
  async label() {
    return httpRequest({ method: "POST", url: "https://carrier.example/labels" });
  }
}
`;

/**
 * A workflow that answers, with two steps of no settings, settings written as code (a constant,
 * milliseconds, a template), and a step that undoes another.
 */
export const REFUND_ORDER = "apps/api/src/orders/workflows/refund-order.workflow.ts";
export const REFUND = `import { Step, waitFor } from "@repo/workflow";
import { orderShippedEvent } from "#src/orders/events/order-shipped.event";

const MAX = 4;

@Workflow({ slug: "refund-order", trigger: { type: "manual" } })
export class RefundOrderWorkflow {
  async run(input: { order_id: string }) {
    await this.check();
    await this.refund();
    await this.notify();
    await waitFor(orderShippedEvent, { key: "shipped", timeout: 60000 });
    if (input.order_id === "") {
      throw new WorkflowError(404, \`Order \${input.order_id} not found\`);
    }
    return { refunded: true };
  }

  @Step()
  async check() {}

  @Step({ attempts: MAX, undo: "cancelRefund" })
  async refund() {}

  @Step({ attempts: 5 })
  async cancelRefund() {}

  @Step()
  async notify() {}
}
`;

/**
 * A workflow an event starts, whose input has fields: a condition that calls a step, a method
 * written as a variable, and options written as a variable.
 */
export const WATCH_ORDER = "apps/api/src/orders/workflows/watch-order.workflow.ts";
export const WATCH = `import { emit, Step } from "@repo/workflow";
import { httpRequest } from "@repo/workflow/runtime";

const options = { url: "https://carrier.example/labels" };
const verb = "POST";

@Workflow({ slug: "watch-order", trigger: { type: "event", event: "order.shipped" } })
export class WatchOrderWorkflow {
  async run(input: { order_id: string }) {
    if (await this.paid()) {
      await emit("order.watched", { order_id: input.order_id });
    }
    await this.post();
    await this.send();
  }

  @Step()
  async paid() {
    return true;
  }

  @Step()
  async post() {
    return httpRequest({ method: verb, url: "https://carrier.example/a" });
  }

  @Step()
  async send() {
    return httpRequest(options);
  }
}
`;

/** A workflow with a block of code: statements that are no part. */
export const COUNT_ORDER = "apps/api/src/orders/workflows/count-order.workflow.ts";
export const COUNT = `import { Step } from "@repo/workflow";

@Workflow({ slug: "count-order", trigger: { type: "manual" } })
export class CountOrderWorkflow {
  async run(input: { items: { quantity: number }[] }) {
    let total = 0;
    for (const item of input.items) {
      total += item.quantity;
    }
    await this.report();
  }

  @Step()
  async report() {}
}
`;
/** The code of its block, as its drawer shows it. */
export const COUNT_CODE = `let total = 0;
for (const item of input.items) {
  total += item.quantity;
}`;

/** What the formatter of the tests adds, once: the formatted text is not the writer's. */
export const FORMATTED = "// formatted\n";

/** SHIP_ORDER as typed in the Code view: the formatter changes it near its top and its end. */
export const UNTIDY = TEXT.replace("import {", "import  {");

/** `label` without its call: an HTTP call chooses its « Nouvel essai », another step types them. */
export const asCode = (text: string) =>
  text.replace(
    'return httpRequest({ method: "POST", url: "https://carrier.example/labels" });',
    "",
  );

/** What the fake API saw: the files it formatted, the drafts it saved. */
export const formats: string[] = [];
export const saves: string[] = [];
/** A workflow an event of its application starts, its input that event's schema. */
export const PAY_ORDER = "apps/api/src/orders/workflows/pay-order.workflow.ts";
export const PAY = `import { Step } from "@repo/workflow";
import type { z } from "zod";

import { orderPaidEvent } from "#src/orders/events/order-paid.event";

type Input = z.output<typeof orderPaidEvent.schema>;

@Workflow({
  slug: "pay-order",
  name: "Payer une commande",
  version: 1,
  trigger: { type: "event", event: orderPaidEvent.name },
  input: orderPaidEvent.schema,
})
export class PayOrderWorkflow {
  async run(input: Input) {
    await this.charge();
  }

  @Step()
  async charge() {}
}
`;

/** A workflow a route calls. */
export const CHARGE_ORDER = "apps/api/src/orders/workflows/charge-order.workflow.ts";
export const CHARGE = `import { Step } from "@repo/workflow";

@Workflow({
  slug: "charge-order",
  name: "Débiter une commande",
  version: 1,
  trigger: { type: "http" },
  route: { method: "POST", path: "/charge" },
})
export class ChargeOrderWorkflow {
  async run(input: { order_id: string }) {
    await this.charge();
  }

  @Step()
  async charge() {}
}
`;

/** A workflow written with `defineWorkflow`, whose type takes no description. */
export const LEGACY_SYNC = "apps/api/src/ops/workflows/legacy-sync.workflow.ts";
export const LEGACY = `import { defineWorkflow, step } from "@repo/workflow";
import { z } from "zod";

export const legacySync = defineWorkflow({
  slug: "legacy-sync",
  name: "Synchroniser l'ancien système",
  version: 1,
  trigger: { type: "event", event: "legacy.sync_requested" },
  input: z.object({ since: z.iso.datetime() }),
  async run(_ctx, input) {
    await step("export", async () => input.since);
  },
});
`;

/** A workflow an event of a package of the project starts, not one of its application. */
export const BILL_ORDER = "apps/api/src/orders/workflows/bill-order.workflow.ts";
export const BILL = PAY.replace(
  'import { orderPaidEvent } from "#src/orders/events/order-paid.event";',
  'import { invoiceSentEvent } from "@repo/billing/events/invoice-sent.event";',
)
  .replaceAll("orderPaidEvent", "invoiceSentEvent")
  .replace('slug: "pay-order"', 'slug: "bill-order"');

/**
 * What the fake API serves and how its formatter answers, which a test changes: each test starts
 * again from these (beforeEach below). An object, so the test files can change what they import.
 */
export const served = {
  formatter: "up" as "up" | "down" | "invalid",
  /** A format held until the test lets it go: an edit on its way. */
  gate: undefined as { promise: Promise<void>; release: () => void } | undefined,
  formatRequests: 0,
  /** The texts of SHIP_ORDER, WATCH_ORDER, PAY_ORDER and CHARGE_ORDER the API serves. */
  shipOrder: TEXT,
  watchOrder: WATCH,
  payOrder: PAY,
  chargeOrder: CHARGE,
};

export const AT = { from: 0, to: 10, line: 1, endLine: 1 };

/** What the index of the branch has: events of the application and of a package, a workflow. */
export const INDEXED = [
  {
    kind: "event",
    path: "apps/api/src/orders/events/order-shipped.event.ts",
    at: AT,
    declaredAs: "orderShippedEvent",
    name: "order.shipped",
    fields: ["order_id"],
  },
  {
    kind: "event",
    path: "packages/billing/src/events/invoice-sent.event.ts",
    at: AT,
    declaredAs: "invoiceSentEvent",
    name: "invoice.sent",
    fields: [],
  },
  {
    kind: "event",
    path: "packages/billing/src/events/invoice-reminded.event.ts",
    at: AT,
    declaredAs: "invoiceRemindedEvent",
    name: "invoice.reminded_after_the_second_unpaid_period_of_a_yearly_subscription",
    fields: [],
  },
  {
    kind: "event",
    path: "apps/api/src/orders/events/order-paid.event.ts",
    at: AT,
    declaredAs: "orderPaidEvent",
    name: "order.paid",
    fields: ["order_id", "amount"],
  },
  {
    kind: "workflow",
    path: CHARGE_ORDER,
    at: AT,
    slug: "charge-order",
    name: "Débiter une commande",
    version: 1,
    trigger: { type: "http", method: "POST", path: "/charge" },
    emits: [],
    waits: [],
  },
];

/** The index of the branch, as the API answers it. */
export const indexOf = (elements: readonly object[]) =>
  HttpResponse.json({ branch: "main", head: HEAD, truncated: false, problems: [], elements });

/** Holds every format request until the function it gives is called. */
export const holdFormat = () => {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  served.gate = { promise, release };
  return () => {
    served.gate = undefined;
    release();
  };
};

beforeEach(() => {
  formats.length = 0;
  saves.length = 0;
  served.formatter = "up";
  served.formatRequests = 0;
  served.shipOrder = TEXT;
  served.watchOrder = WATCH;
  served.payOrder = PAY;
  served.chargeOrder = CHARGE;
});

afterEach(() => {
  served.gate?.release();
  served.gate = undefined;
  vi.restoreAllMocks();
});

export const worker = mockApi(
  getListProjectsMockHandler({ projects: [project] }),
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(repository)),
  http.get("*/projects/:projectId/repository/drafts", () =>
    HttpResponse.json({ branch: "main", head: HEAD, drafts: [] }),
  ),
  http.put("*/projects/:projectId/repository/drafts", async ({ request }) => {
    const body = (await request.json()) as { path: string; content: string };
    saves.push(body.content);
    return HttpResponse.json({
      branch: "main",
      path: body.path,
      content: body.content,
      base: HEAD,
      baseSha: "a".repeat(40),
      updatedAt: "2026-11-25T10:00:00.000Z",
    });
  }),
  http.post("*/projects/:projectId/repository/format", async ({ request }) => {
    const body = (await request.json()) as { content: string };
    served.formatRequests += 1;
    if (served.gate) await served.gate.promise;
    if (served.formatter === "down") {
      return HttpResponse.json(
        { statusCode: 503, problem: "executor_unavailable", message: "Down" },
        { status: 503 },
      );
    }
    if (served.formatter === "invalid") {
      return HttpResponse.json(
        {
          statusCode: 400,
          problem: "unformatted",
          message: "The code cannot be formatted: Unexpected token.",
          said: "Unexpected token.",
        },
        { status: 400 },
      );
    }
    formats.push(body.content);
    // The formatter of the tests puts the spaces of an import right, and leaves a mark at the
    // end, once.
    const tidy = body.content.replace("import  {", "import {");
    return HttpResponse.json({
      content: tidy.endsWith(FORMATTED) ? tidy : `${tidy}${FORMATTED}`,
    });
  }),
  http.get("*/projects/:projectId/repository/index", () => indexOf(INDEXED)),
  http.get("*/projects/:projectId/repository/tree", ({ request }) =>
    HttpResponse.json({
      branch: "main",
      path: new URL(request.url).searchParams.get("path") ?? "",
      entries: [],
    }),
  ),
  // No draft of the files an edit reads: they are those of the branch.
  http.get("*/projects/:projectId/repository/drafts/file", () =>
    HttpResponse.json({ problem: "not_found" }, { status: 404 }),
  ),
  http.get("*/projects/:projectId/repository/file", ({ request }) => {
    const path = new URL(request.url).searchParams.get("path")!;
    const content =
      {
        [REFUND_ORDER]: REFUND,
        [WATCH_ORDER]: served.watchOrder,
        [PAY_ORDER]: served.payOrder,
        [CHARGE_ORDER]: served.chargeOrder,
        [LEGACY_SYNC]: LEGACY,
        [BILL_ORDER]: BILL,
        [COUNT_ORDER]: COUNT,
        // What an edit reads before it imports from the engine.
        "packages/workflow/src/index.ts": ENGINE_INDEX,
      }[path] ?? served.shipOrder;
    return HttpResponse.json({
      branch: "main",
      path,
      sha: "a".repeat(40),
      commit: HEAD,
      size: content.length,
      encoding: "utf-8",
      content,
    });
  }),
);

/** The entry file of an engine that has every name an edit may import. */
const ENGINE_INDEX =
  'export { emit, group, launch, lock, sleep, Step, transaction, waitFor, WorkflowError } from "./steps";';

/** An option of the menu that adds a part, by its label: the hint of the highlighted one aside. */
export const label = (option: Element) => option.querySelector("span")?.textContent;

/**
 * A cell of a field table as it reads (G3): the name its field holds after its path, the type its
 * list has chosen, « oui » or « non » for a box, else its text.
 */
export const cellText = (cell: Element) => {
  const name = cell.querySelector<HTMLInputElement>("input:not([type=checkbox])");
  if (name) return `${cell.textContent}${name.value}`;
  const type = cell.querySelector("select");
  if (type) return type.selectedOptions[0]?.textContent;
  const box = cell.querySelector<HTMLInputElement>("input[type=checkbox]");
  if (box) return box.checked ? "oui" : "non";
  return cell.textContent;
};

/** The code a preview of the menu that adds a part shows. */
export const codeIn = (preview: { element: () => Element }) =>
  preview.element().querySelector("code")?.textContent;

/** The editor at a workflow, in the pile. */
export const open = (path = SHIP_ORDER) => {
  setPreferences({ editorView: "pile" });
  return renderApp(`/projects/boutique/editor?path=${path}`, { keepPreferences: true });
};

/** As long as an edit may take under load: the writer, the formatter, the reading again. */
export const SOON = { timeout: 5000 };

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Drafts the fake API keeps, by path: listed, read, saved and given up. */
export const keepDrafts = () => {
  const drafts = new Map<string, string>();
  let discarding: Promise<void> | undefined;
  const meta = { base: HEAD, baseSha: "a".repeat(40), updatedAt: "2026-11-25T10:00:00.000Z" };
  worker.use(
    http.get("*/projects/:projectId/repository/drafts", () =>
      HttpResponse.json({
        branch: "main",
        head: HEAD,
        drafts: [...drafts.keys()].map((path) => ({
          path,
          kind: "modified",
          ...meta,
          stale: false,
          conflicted: false,
        })),
      }),
    ),
    http.get("*/projects/:projectId/repository/drafts/file", ({ request }) => {
      const path = new URL(request.url).searchParams.get("path")!;
      const content = drafts.get(path);
      return content === undefined
        ? HttpResponse.json(
            { statusCode: 404, problem: "not_found", message: "No draft" },
            { status: 404 },
          )
        : HttpResponse.json({ branch: "main", path, content, ...meta });
    }),
    http.put("*/projects/:projectId/repository/drafts", async ({ request }) => {
      const body = (await request.json()) as { path: string; content: string };
      saves.push(body.content);
      drafts.set(body.path, body.content);
      return HttpResponse.json({
        branch: "main",
        path: body.path,
        content: body.content,
        ...meta,
      });
    }),
    http.delete("*/projects/:projectId/repository/drafts", async ({ request }) => {
      await discarding;
      drafts.delete(new URL(request.url).searchParams.get("path")!);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  /** Holds each discard until the function it gives is called. */
  const holdDiscards = () => {
    let release = () => {};
    discarding = new Promise<void>((resolve) => {
      release = resolve;
    });
    return release;
  };
  return { drafts, holdDiscards };
};

/**
 * A draft of PAY_ORDER (or of `path`, holding `text`) the branch went past, as the fake API keeps
 * it: merged, it takes `version: 2` from the branch, more slowly than a write lands (`mergeMs`).
 * The base each save carried is kept.
 */
export const staleDraft = (mergeMs = 200, { path = PAY_ORDER, text = PAY } = {}) => {
  const DRAFTED = { baseSha: "a".repeat(40), updatedAt: "2026-11-25T10:00:00.000Z" };
  const draft = { stored: text, stale: true, merged: [] as string[], bases: [] as string[] };
  worker.use(
    http.get("*/projects/:projectId/repository/drafts", () =>
      HttpResponse.json({
        branch: "main",
        head: HEAD,
        drafts: [
          {
            path,
            kind: "modified",
            base: HEAD,
            ...DRAFTED,
            stale: draft.stale,
            conflicted: false,
          },
        ],
      }),
    ),
    http.get("*/projects/:projectId/repository/drafts/file", () =>
      HttpResponse.json({
        branch: "main",
        path,
        content: draft.stored,
        base: HEAD,
        ...DRAFTED,
      }),
    ),
    http.put("*/projects/:projectId/repository/drafts", async ({ request }) => {
      const body = (await request.json()) as { path: string; content: string; base: string };
      saves.push(body.content);
      // The save of another file, which a pane of the test before sent as it went: not this draft.
      if (body.path === path) {
        draft.bases.push(body.base);
        draft.stored = body.content;
      }
      return HttpResponse.json({
        branch: "main",
        path: body.path,
        content: body.content,
        base: body.base,
        ...DRAFTED,
      });
    }),
    http.post("*/projects/:projectId/repository/drafts/merge", async () => {
      // Slower than the write a field sends: the draft is merged as the server holds it.
      await pause(mergeMs);
      draft.merged.push(draft.stored);
      draft.stored = draft.stored.replace("version: 1", "version: 2");
      draft.stale = false;
      return HttpResponse.json({
        conflicts: 0,
        deleted: false,
        draft: {
          branch: "main",
          path,
          content: draft.stored,
          base: "b".repeat(40),
          ...DRAFTED,
        },
      });
    }),
  );
  return draft;
};

/** The text of the editor of code, behind the views. */
export const code = () =>
  [...document.querySelectorAll(".cm-content .cm-line")].map((line) => line.textContent).join("\n");

/** The live region above the tabs of a workflow, which says what the formatter said. */
export const formatStatus = () => {
  const tabs = document.querySelector('[role="tablist"][aria-label="Nœuds du workflow"]');
  const found = [...document.querySelectorAll<HTMLElement>('[role="status"]')].find(
    (status) => tabs !== null && status.nextElementSibling === tabs.parentElement,
  );
  if (!found) throw new Error("No live region above the tabs");
  return found;
};
