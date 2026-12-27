import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

// The command as a workflow runs it, one event at a time: `node scripts/project-status.ts`, with a
// `fetch` that a preloaded module replaces, so that no GitHub is called and the script is not
// touched. What it must get right is what an event writes to the Roadmap project, and what it
// leaves alone.

const script = join(import.meta.dirname, "project-status.ts");
const root = mkdtempSync(join(tmpdir(), "project-status-events-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const preload = `
import { appendFileSync, readFileSync } from "node:fs";
const dir = process.env.FAKE_DIR;
const state = JSON.parse(readFileSync(dir + "/state.json", "utf8"));
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
globalThis.fetch = async (url, init = {}) => {
  const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
  appendFileSync(dir + "/requests.log", JSON.stringify({ url, body }) + "\\n");
  const path = String(url).replace("https://api.github.com/", "");
  if (path === "orgs/o/issue-fields") return json(state.issueFields);
  if (path.endsWith("/issue-field-values")) return json({}, state.priorityWriteFails ? 500 : 200);
  const query = body.query;
  if (query.includes("projectV2(number")) return json({ data: { organization: { projectV2: state.project } } });
  if (query.includes("issue(number")) return json({ data: { repository: { issue: state.issue } } });
  if (query.includes("addProjectV2ItemById")) {
    const name = state.itemStatus;
    return json({ data: { addProjectV2ItemById: { item: { id: "item-1", fieldValueByName: name ? { name } : null } } } });
  }
  if (query.includes("updateProjectV2ItemFieldValue")) return json({ data: {} });
  return json({ errors: [{ message: "unexpected query" }] });
};
`;

const STATUSES = ["Idea", "Planned", "Ready", "In progress", "In review", "On dev"];
const option = (name: string) => ({ id: `opt-${name}`, name });

type State = {
  issue?: object | null;
  itemStatus?: string;
  statuses?: string[];
  issueFields?: object[];
  priorityWriteFails?: boolean;
};

const issue = (over: object = {}) => ({
  id: "issue-id",
  number: 212,
  state: "OPEN",
  stateReason: null,
  issueType: { name: "Task" },
  labels: { nodes: [] },
  subIssues: { nodes: [] },
  parent: null,
  ...over,
});

let count = 0;

/** Runs one event and tells what the script said and what it asked of GitHub. */
function run(
  event: string,
  payload: object,
  state: State = {},
  env: Record<string, string | undefined> = {},
) {
  const dir = join(root, `case-${(count += 1)}`);
  mkdirSync(dir);
  writeFileSync(join(dir, "preload.mjs"), preload);
  writeFileSync(join(dir, "payload.json"), JSON.stringify(payload));
  writeFileSync(
    join(dir, "state.json"),
    JSON.stringify({
      issue: issue(),
      issueFields: [],
      ...state,
      project: {
        id: "project",
        field: { id: "F", options: (state.statuses ?? STATUSES).map(option) },
        fields: {
          nodes: [
            { id: "A", name: "Area", dataType: "TEXT" },
            { id: "P", name: "Priority", options: [option("High"), option("Low")] },
          ],
        },
      },
    }),
  );
  const result = spawnSync(process.execPath, ["--import", join(dir, "preload.mjs"), script], {
    encoding: "utf8",
    env: {
      ...process.env,
      FAKE_DIR: dir,
      GITHUB_REPOSITORY: "o/r",
      GITHUB_EVENT_NAME: event,
      GITHUB_EVENT_PATH: join(dir, "payload.json"),
      GITHUB_TOKEN: "t",
      PROJECT_TOKEN: "p",
      PROJECT_NUMBER: "1",
      ...env,
    },
  });
  const log = join(dir, "requests.log");
  const requests = existsSync(log)
    ? readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Request)
    : [];
  // What was written to the project: the item, the field and the value.
  const written = requests
    .filter((request) => request.body?.query?.includes("updateProjectV2ItemFieldValue"))
    .map(({ body }) => [body?.variables?.field, body?.variables?.value]);
  return { status: result.status, out: result.stdout, err: result.stderr, requests, written };
}

type Request = {
  url: string;
  body?: { query?: string; variables?: { field?: string; value?: unknown } };
};

const branchCreated = (ref: string) => ({ ref, ref_type: "branch" });
const pull = (over: object = {}) => ({
  action: "opened",
  pull_request: {
    number: 9,
    state: "open",
    draft: false,
    merged: false,
    body: "Closes #7",
    base: { ref: "dev" },
    head: { ref: "claude/x" },
    ...over,
  },
});

// Each case starts a node process: it is given the time a loaded runner needs.
describe("what an event writes to the Roadmap project", { timeout: 30_000 }, () => {
  it("puts the issue of a new branch in progress", () => {
    const done = run("create", branchCreated("task/212-a-page"));
    expect(done.status).toBe(0);
    expect(done.written).toEqual([["F", { singleSelectOptionId: "opt-In progress" }]]);
    expect(done.out).toContain("#212: In progress");
  });

  it("leaves a closed issue where what finished it put it", () => {
    const done = run("create", branchCreated("task/212-a-page"), {
      issue: issue({ state: "CLOSED" }),
    });
    expect(done.status).toBe(0);
    expect(done.written).toEqual([]);
  });

  it("puts the issue of a pull request in review, but not while it is a draft", () => {
    const open = run("pull_request", pull());
    expect(open.written).toEqual([["F", { singleSelectOptionId: "opt-In review" }]]);
    const draft = run("pull_request", pull({ draft: true, head: { ref: "claude/x" } }));
    expect(draft.out).toContain("Nothing to move.");
    expect(draft.requests).toEqual([]);
  });

  it("does nothing for a branch of no issue, and asks GitHub for nothing", () => {
    const done = run("create", branchCreated("claude/a-topic"));
    expect(done.status).toBe(0);
    expect(done.out).toContain("Nothing to move.");
    expect(done.requests).toEqual([]);
  });

  it("does nothing, and asks GitHub for nothing, where the project is not set up", () => {
    const done = run("create", branchCreated("task/212-a-page"), {}, { PROJECT_TOKEN: "" });
    expect(done.status).toBe(0);
    expect(done.out).toContain("No PROJECT_TOKEN");
    expect(done.requests).toEqual([]);
  });

  it("fails, and writes nothing, when the project has no such status", () => {
    const done = run("create", branchCreated("task/212-a-page"), {
      statuses: ["Idea", "Ready"],
    });
    expect(done.status).not.toBe(0);
    expect(done.err).toContain('no option "In progress"');
    expect(done.written).toEqual([]);
  });
});

describe("the triage of an issue", { timeout: 30_000 }, () => {
  const opened = { action: "opened", issue: { number: 212 } };
  const labelled = issue({ labels: { nodes: [{ name: "area:web" }, { name: "priority:high" }] } });

  it("gives a new task the status of its type, and its Area and Priority from its labels", () => {
    const done = run("issues", opened, { issue: labelled });
    expect(done.status).toBe(0);
    expect(done.written).toEqual([
      ["F", { singleSelectOptionId: "opt-Ready" }],
      ["A", { text: "web" }],
      ["P", { singleSelectOptionId: "opt-High" }],
    ]);
  });

  it("leaves the status of an issue whose work has started, and still sets its fields", () => {
    const done = run("issues", opened, { issue: labelled, itemStatus: "In progress" });
    expect(done.written).toEqual([
      ["A", { text: "web" }],
      ["P", { singleSelectOptionId: "opt-High" }],
    ]);
  });

  it("leaves a field alone whose label names no option", () => {
    const odd = issue({ labels: { nodes: [{ name: "priority:urgent" }] } });
    const done = run("issues", opened, { issue: odd, itemStatus: "In progress" });
    expect(done.written).toEqual([]);
  });

  it("writes the Priority of the organization on the issue itself", () => {
    const done = run("issues", opened, {
      issue: labelled,
      issueFields: [{ id: 5, name: "Priority", options: [{ name: "High" }, { name: "Low" }] }],
    });
    const write = done.requests.find((request) => request.url.endsWith("/issue-field-values"));
    expect(write?.url).toBe("https://api.github.com/repos/o/r/issues/212/issue-field-values");
    expect(write?.body).toEqual({ issue_field_values: [{ field_id: 5, value: "High" }] });
  });

  it("goes on when the Priority of the organization cannot be written", () => {
    const done = run("issues", opened, {
      issue: labelled,
      issueFields: [{ id: 5, name: "Priority", options: [{ name: "High" }] }],
      priorityWriteFails: true,
    });
    expect(done.status).toBe(0);
    expect(done.out).toContain("its Priority cannot be written");
    expect(done.out).toContain("#212: triaged");
  });
});
