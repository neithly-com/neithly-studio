import { describe, expect, it } from "vitest";

import {
  parametersOf,
  pathOfRoute,
  routeLabel,
  routeOfCall,
  routesOf,
} from "#src/components/organigram/http-routes";

describe("the routes of another application, in the path of an HTTP call", () => {
  it("names a route by its method and its path", () => {
    expect(routeLabel({ method: "post", path: "/invoices" })).toBe("POST /invoices");
  });

  it("reads the parameters of a path written for a route, given or not", () => {
    expect(parametersOf("/invoices/:id", "/invoices/${input.invoice_id}")).toEqual([
      { name: "id", value: "input.invoice_id" },
    ]);
    expect(parametersOf("/invoices/:id", "/invoices/:id")).toEqual([
      { name: "id", value: undefined },
    ]);
    expect(parametersOf("/invoices", "/invoices/")).toEqual([]);
    expect(parametersOf("/a/:x/b/:y", "/a/${input.a / input.b}/b/${y}")).toEqual([
      { name: "x", value: "input.a / input.b" },
      { name: "y", value: "y" },
    ]);
  });

  it("does not take another route for this one", () => {
    expect(parametersOf("/invoices/:id", "/invoices")).toBeUndefined();
    expect(parametersOf("/invoices/:id", "/orders/${input.id}")).toBeUndefined();
    expect(parametersOf("/invoices", "/invoices/${input.id}")).toBeUndefined();
    expect(parametersOf("/invoices/:id", "/invoices/42")).toBeUndefined();
  });

  it("finds the route of a call by its method too, none for a call written by hand", () => {
    const routes = [
      { method: "GET", path: "/invoices/:id" },
      { method: "DELETE", path: "/invoices/:id" },
    ];
    expect(routeOfCall(routes, "delete", "/invoices/${input.id}")).toBe(routes[1]);
    expect(routeOfCall(routes, "POST", "/invoices/${input.id}")).toBeUndefined();
    expect(routeOfCall(routes, "GET", "/invoices/legacy")).toBeUndefined();
  });

  it("writes a route as a path, the parameters given as expressions", () => {
    expect(pathOfRoute("/invoices/:id")).toBe("/invoices/:id");
    expect(pathOfRoute("/invoices/:id", { id: " input.invoice_id " })).toBe(
      "/invoices/${input.invoice_id}",
    );
    expect(pathOfRoute("/a/:x/b/:y", { x: "input.a" })).toBe("/a/${input.a}/b/:y");
  });

  it("lists the routes the workflows of an application answer, each once, none when it has none", () => {
    const http = (path: string, method: string, route: string) => ({
      kind: "workflow",
      path,
      trigger: { type: "http", method, path: route },
    });
    const elements = [
      http("apps/billing/src/a.workflow.ts", "post", "/invoices"),
      http("apps/billing/src/a.v1.workflow.ts", "post", "/invoices"),
      http("apps/billing/src/b.workflow.ts", "GET", "/invoices/:id"),
      http("apps/stock/src/c.workflow.ts", "GET", "/stock"),
      { kind: "workflow", path: "apps/billing/src/d.workflow.ts", trigger: { type: "manual" } },
      { kind: "event", path: "apps/billing/src/e.event.ts" },
    ];
    expect(routesOf("billing", elements)).toEqual([
      { method: "POST", path: "/invoices" },
      { method: "GET", path: "/invoices/:id" },
    ]);
    expect(routesOf("billing-two", elements)).toBeUndefined();
  });
});
