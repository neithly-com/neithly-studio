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

/** The distances between a workflow started by a route and the next one below it. */
function stepsBetweenFlows(graph: FluxGraph): Set<number> {
  const layout = layoutOf(graph);
  const started = new Set(
    layout.edges.filter((edge) => edge.from.startsWith("start:")).map((edge) => edge.to),
  );
  const tops = layout.nodes
    .filter((item) => started.has(item.node.key))
    .map((item) => item.y)
    .toSorted((a, b) => a - b);
  return new Set(tops.slice(1).map((top, index) => top - tops[index]!));
}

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

  it("spaces the flows evenly when some of them emit a same event", () => {
    const emits = ["booking.answered"];
    const booking = graphOf([api], {
      api: [
        workflow("add-vehicle", http("POST", "/vehicles")),
        workflow("answer-booking", http("POST", "/bookings/{id}/answer"), { emits }),
        workflow("cancel-booking", http("POST", "/bookings/{id}/cancel"), { emits }),
        workflow("cancel-trip", http("POST", "/trips/{id}/cancel"), { emits }),
        workflow("complete-trip", http("POST", "/trips/{id}/complete"), { emits }),
        workflow("list-bookings", http("GET", "/bookings")),
      ],
    });

    expect(stepsBetweenFlows(booking)).toEqual(new Set([72]));
  });

  it("spaces the flows evenly when one of them fans out to many workflows", () => {
    const fanOut = graphOf([api], {
      api: [
        workflow("first", http("POST", "/first")),
        workflow("pay-order", http("POST", "/pay"), { emits: ["order.paid", "order.seen"] }),
        workflow("last", http("POST", "/last")),
        workflow("ship-order", on("order.paid")),
        workflow("invoice-order", on("order.paid")),
        workflow("count-order", on("order.seen")),
      ],
    });

    expect(stepsBetweenFlows(fanOut)).toEqual(new Set([72]));
  });

  // A project holds as many applications as it has folders: the Flux has no number it is drawn for.
  it("draws the chains of thirty applications, every box once and none over another", () => {
    const apps = Array.from({ length: 30 }, (_, index) =>
      application(index + 1, `app${index}`, `Application ${index}`),
    );
    const described = Object.fromEntries(
      apps.map((item) => [
        item.slug,
        [
          workflow(`${item.slug}-pay`, http("POST", `/${item.slug}/pay`), {
            emits: [`${item.slug}.paid`],
          }),
          workflow(`${item.slug}-ship`, on(`${item.slug}.paid`)),
        ],
      ]),
    );
    const layout = layoutOf(graphOf(apps, described));

    expect(layout.nodes.filter((item) => item.node.kind === "workflow")).toHaveLength(60);
    expect(new Set(layout.nodes.map((item) => item.node.key)).size).toBe(layout.nodes.length);
    for (const [index, a] of layout.nodes.entries()) {
      for (const b of layout.nodes.slice(index + 1)) {
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    }
  });
});
