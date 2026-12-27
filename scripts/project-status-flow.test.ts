import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reconcile, STATUS } from "#scripts/project-status";

type Child = { number: number; state: string; stateReason: string | null; closedAt: string | null };
type Node = { number: number; state: string; type: string; status: string; children?: Child[] };

const done = (number: number): Child => ({
  number,
  state: "CLOSED",
  stateReason: "COMPLETED",
  closedAt: "2026-12-27T03:00:00Z",
});
const open = (number: number): Child => ({
  number,
  state: "OPEN",
  stateReason: null,
  closedAt: null,
});

/** A GitHub that holds the issues of a project, and records what it is asked and told to write. */
function fakeGitHub(nodes: Node[]) {
  const asked: string[] = [];
  const written: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace("https://api.github.com/", "");
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      if (path !== "graphql") {
        asked.push(path);
        if (init?.method === "PATCH") {
          written.push(`${path.split("/").at(-1)} ${body.state}`);
          return Response.json({});
        }
        if (path.startsWith("repos/o/r/issues?") || path.startsWith("repos/o/r/pulls?")) {
          return Response.json([]);
        }
        throw new Error(`unexpected ${path}`);
      }
      if (body.query.includes("updateProjectV2ItemFieldValue")) {
        written.push(`${body.variables.item} ${body.variables.value.singleSelectOptionId}`);
        return Response.json({ data: {} });
      }
      const items = nodes.map(({ number, state, type, status, children = [] }) => ({
        id: `item ${number}`,
        content: {
          number,
          state,
          stateReason: state === "CLOSED" ? "COMPLETED" : null,
          issueType: { name: type },
          labels: { nodes: [] },
          // Given only when asked for, as GitHub does.
          ...(body.query.includes("subIssues(") && { subIssues: { nodes: children } }),
        },
        fieldValueByName: { name: status },
        area: null,
      }));
      return Response.json({
        data: {
          organization: {
            projectV2: { items: { pageInfo: { hasNextPage: false, endCursor: "" }, nodes: items } },
          },
        },
      });
    }),
  );
  return { asked, written };
}

const context = {
  repository: "o/r",
  token: "t",
  projectToken: "p",
  project: {
    id: "project",
    number: 1,
    field: "status",
    options: new Map(Object.values(STATUS).map((status) => [status, status])),
    fields: new Map(),
  },
  issueFields: new Map(),
};

describe("the reading of the whole project", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("closes a feature with the last of its sub-issues, and leaves one that has some open", async () => {
    const { written } = fakeGitHub([
      {
        number: 1,
        state: "OPEN",
        type: "Feature",
        status: STATUS.inProgress,
        children: [done(3), done(4), { ...done(7), stateReason: "NOT_PLANNED" }],
      },
      {
        number: 2,
        state: "OPEN",
        type: "Feature",
        status: STATUS.inProgress,
        children: [done(5), open(6)],
      },
      { number: 3, state: "CLOSED", type: "Task", status: STATUS.onDev },
      { number: 4, state: "CLOSED", type: "Task", status: STATUS.onDev },
      { number: 5, state: "CLOSED", type: "Task", status: STATUS.onDev },
      { number: 6, state: "OPEN", type: "Task", status: STATUS.ready },
    ]);
    await reconcile(context);
    expect(written).toEqual([`item 1 ${STATUS.onDev}`, "1 closed"]);
  });

  // The quota is that of the whole repository: the queue waits when it is used up.
  it("asks GitHub no more for a project of many features", async () => {
    const features = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        number: index + 1,
        state: "OPEN",
        type: "Feature",
        status: STATUS.ready,
        children: [open(1000 + index)],
      }));
    const few = fakeGitHub(features(1));
    await reconcile(context);
    const many = fakeGitHub(features(80));
    await reconcile(context);
    expect(many.asked).toEqual(few.asked);
  });
});
