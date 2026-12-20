// The methods of a controller and of a function drawn as a workflow is (#510).
// The fake API and the texts it serves: fixtures.tsx.
import "../styles.css";
import { describe, expect, it } from "vitest";

import { TEXT, open, served } from "#src/visual-edit/fixtures";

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
      const group = screen.getByRole("group", { name: "Méthode affichée" });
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
