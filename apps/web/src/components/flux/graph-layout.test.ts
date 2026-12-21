import { describe, expect, it } from "vitest";

import type { Application, Environment, EnvironmentPlan } from "#src/api/generated/api.schemas";

import { fluxChains } from "./chains";
import { type FluxGraph, fluxGraph } from "./graph";
import { graphLayout } from "./graph-layout";

type Plan = NonNullable<EnvironmentPlan["applications"][number]["plan"]>;
type Workflow = Plan["workflows"][number];
type Trigger = Workflow["versions"][number]["trigger"];

const id = (index: number) => `0198f0b2-0000-7000-8000-${String(index).padStart(12, "0")}`;

const application = (index: number, slug: string, name: string, type = "api"): Application => ({
  id: id(index),
  slug,
  name,
  type: type as Application["type"],
  group: null,
  missingSince: null,
  upcoming: false,
});
const api = application(1, "api", "API principale");

const workflow = (
  slug: string,
  trigger: Trigger,
  {
    emits = [],
    waits = [],
    name = slug,
  }: { emits?: string[]; waits?: string[]; name?: string } = {},
): Workflow => ({
  slug,
  name,
  version: 1,
  inRequest: false,
  versions: [{ version: 1, trigger, emits, waits }],
});
const http = (method: string, path: string): Trigger => ({ type: "http", method, path });
const on = (event: string): Trigger => ({ type: "event", event });

/** A graph of the applications given, deployed in Local, each with the workflows it describes. */
function graphOf(applications: Application[], described: Record<string, Workflow[]>): FluxGraph {
  const environment: Environment = {
    id: id(100),
    slug: "local",
    name: "Local",
    icon: null,
    color: null,
    branch: null,
    protected: false,
    deployedByTool: false,
    readByBrowser: false,
    createdAt: "2026-11-12T09:00:00.000Z",
    deployments: applications.map((item, index) => ({
      applicationId: item.id,
      url: `http://localhost:${3000 + index}`,
      connected: true,
      keySetAt: null,
    })),
  };
  const plan: EnvironmentPlan = {
    applications: applications
      .filter((item) => item.type === "api")
      .map((item, index) => ({
        applicationId: item.id,
        source: "live",
        readAt: "2026-11-12T09:00:00.000Z",
        plan: {
          id: item.slug,
          port: 3000 + index,
          serves: { root: true, modules: [] },
          events: [],
          workflows: described[item.slug] ?? [],
        },
      })),
  };
  return fluxGraph({ applications, environment, plan, workflows: undefined, health: undefined });
}

const layoutOf = (graph: FluxGraph) => graphLayout(graph, fluxChains(graph));
const placed = (graph: FluxGraph, key: string) => {
  const found = layoutOf(graph).nodes.find((item) => item.node.key === key);
  if (!found) throw new Error(`${key} is not drawn`);
  return found;
};

describe("the layout of the graph of the Flux (#539)", () => {
  const shop = graphOf([api], {
    api: [
      workflow("pay-order", http("POST", "/orders/{id}/pay"), { emits: ["order.paid"] }),
      workflow("ship-order", on("order.paid"), {
        emits: ["order.shipped"],
        waits: ["order.delivered"],
      }),
      workflow("invoice-order", on("order.delivered")),
    ],
  });

  it("draws a start, then its workflow, then the event it emits, then the workflow it starts", () => {
    const layout = layoutOf(shop);
    const lefts = [
      "start:wf:api/pay-order",
      "wf:api/pay-order",
      "event:order.paid",
      "wf:api/ship-order",
    ].map((key) => placed(shop, key).x);
    expect(lefts).toEqual(lefts.toSorted((a, b) => a - b));
    expect(new Set(lefts).size).toBe(4);
    expect(layout.edges.map((edge) => edge.kind).toSorted()).toEqual([
      "emits",
      "emits",
      "starts",
      "starts",
      "starts",
      "unblocks",
    ]);
  });

  it("keeps a chain on one line, every box of a column as wide", () => {
    const middle = (key: string) => {
      const item = placed(shop, key);
      return item.y + item.height / 2;
    };
    expect(middle("wf:api/ship-order")).toBe(middle("start:wf:api/pay-order"));
    expect(placed(shop, "event:order.paid").width).toBe(
      placed(shop, "event:order.delivered").width,
    );
  });

  it("puts an event from outside that a workflow waits for just before that workflow", () => {
    expect(placed(shop, "event:order.delivered").x).toBe(placed(shop, "event:order.paid").x);
    expect(placed(shop, "wf:api/invoice-order").x).toBe(placed(shop, "wf:api/ship-order").x);
  });

  it("draws a loop of events once, each box in its own place", () => {
    const loop = graphOf([api], {
      api: [
        workflow("start", http("POST", "/start"), { emits: ["ping"] }),
        workflow("ping", on("ping"), { emits: ["pong"] }),
        workflow("pong", on("pong"), { emits: ["ping"] }),
      ],
    });
    const layout = layoutOf(loop);
    expect(layout.nodes).toHaveLength(6);
    const boxes = layout.nodes.map((item) => `${item.x}:${item.y}`);
    expect(new Set(boxes).size).toBe(boxes.length);
    expect(placed(loop, "wf:api/pong").x).toBeGreaterThan(placed(loop, "wf:api/ping").x);
  });
});
