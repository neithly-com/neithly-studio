// The methods of a controller and of a function drawn as a workflow is (#510).
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { http } from "msw";
import { describe, expect, it } from "vitest";

import { AT, INDEXED, TEXT, indexOf, open, served, worker } from "#src/visual-edit/fixtures";

const CONTROLLER = `import { Controller, Get, Post } from "@nestjs/common";

@Controller("orders")
export class OrdersController {
  @Get(":id")
  async one(id: string) {
    return id;
  }

  @Post()
  async create() {
    return null;
  }
}
`;

describe("the flows of a controller", () => {
  it("draws the handler of each route, one at a time", async () => {
    served.shipOrder = CONTROLLER;
    try {
      const screen = await open("apps/api/src/orders/orders.controller.ts");
      const group = screen.getByRole("navigation", { name: "Méthode affichée" });
      await expect.element(group).toBeVisible();
      const second = group.getByRole("button", { name: "POST /orders" });
      await expect
        .element(group.getByRole("button", { name: "GET /orders/:id" }))
        .toHaveAttribute("aria-pressed", "true");
      await second.click();
      await expect.element(second).toHaveAttribute("aria-pressed", "true");
      // The views of a workflow stay: its code too.
      const views = screen.getByRole("group", { name: "Vue du workflow" });
      await expect.element(views.getByRole("button", { name: "Code" })).toBeVisible();
      await views.getByRole("button", { name: "Pile" }).click();
      await expect.element(group.getByRole("button", { name: "POST /orders" })).toBeVisible();
    } finally {
      served.shipOrder = TEXT;
    }
  });

  it("lists the routes on the left, and documents the one shown with the workflow it runs", async () => {
    served.shipOrder = CONTROLLER.replace(
      "return null;",
      "return this.workflows.run(CreateOrderWorkflow, {});",
    );
    worker.use(
      http.get("*/projects/:projectId/repository/index", () =>
        indexOf([
          ...INDEXED,
          {
            kind: "workflow",
            path: "apps/api/src/orders/workflows/create-order.workflow.ts",
            at: AT,
            form: "decorator",
            declaredAs: "CreateOrderWorkflow",
            name: "Créer une commande",
            description: "Crée la commande, **payée** d'avance.",
            version: 1,
            trigger: { type: "http", method: "POST", path: "/orders" },
            outline: [],
          },
        ]),
      ),
    );
    try {
      const screen = await open("apps/api/src/orders/orders.controller.ts");
      const list = screen.getByRole("navigation", { name: "Méthode affichée" });
      await expect.element(list.getByRole("button", { name: "GET /orders/:id" })).toBeVisible();
      // The list is a column on the left of what is drawn, not a bar over it.
      const left = list.element().getBoundingClientRect();
      const chart = screen.getByRole("heading", { level: 2, name: "GET /orders/:id" });
      await expect.element(chart).toBeVisible();
      expect(chart.element().getBoundingClientRect().left).toBeGreaterThan(left.right - 1);

      await list.getByRole("button", { name: "POST /orders" }).click();
      const title = screen.getByRole("heading", { level: 2, name: "POST /orders" });
      await expect.element(title).toBeVisible();
      await expect.element(screen.getByText("Lance le workflow", { exact: false })).toBeVisible();
      await expect
        .element(
          // The explorer lists it too: the one over the chart is the last.
          screen.getByRole("button", { name: "Créer une commande" }).last(),
        )
        .toBeVisible();
      await expect.element(screen.getByText("payée")).toBeVisible();
    } finally {
      served.shipOrder = TEXT;
    }
  });

  it("keeps the code of a file with no flow", async () => {
    served.shipOrder = "export const a = 1;\n";
    try {
      const screen = await open("apps/api/src/orders/orders.service.ts");
      await expect
        .element(screen.getByRole("group", { name: "Vue du workflow" }))
        .not.toBeInTheDocument();
    } finally {
      served.shipOrder = TEXT;
    }
  });
});
