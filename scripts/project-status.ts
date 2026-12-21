/**
 * Moves the issues of the Roadmap project as their code goes through the branches
 * (`.github/workflows/project-status.yml`): In progress when a branch names the issue, In review
 * when its pull request to `dev` opens, On dev, On staging and Released as its code reaches those
 * branches. An issue is closed when a pull request merged in `dev` closes it. An epic or a feature
 * follows its sub-issues (`parentStatus`) and is closed with the last of them.
 *
 * A new issue gets a status by its type (`defaultStatus`) until its work starts, and its Area and
 * Priority fields follow its labels.
 *
 * GitHub links an issue to a pull request, and closes it, only when the pull request targets the
 * default branch, `main`: a pull request to `dev` links nothing. So the issues are read from the
 * name of the branch and from the closing keywords of the description, as GitHub would.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export const STATUS = {
  idea: "Idea",
  planned: "Planned",
  ready: "Ready",
  inProgress: "In progress",
  inReview: "In review",
  onDev: "On dev",
  onStaging: "On staging",
  released: "Released",
} as const;
export type Status = (typeof STATUS)[keyof typeof STATUS];

/**
 * Where a new issue starts: a bug or a task is clear enough to be picked up, a feature or an epic
 * still has to be planned, and an issue with no type is an idea to discuss.
 */
export function defaultStatus(type: string | null | undefined): Status {
  if (type === "Bug" || type === "Task") return STATUS.ready;
  if (type === "Feature" || type === "Epic") return STATUS.planned;
  return STATUS.idea;
}

/**
 * The Area and Priority fields that the labels of an issue give (`area:web` → `web`). A project
 * field holds one value: the first area label wins.
 */
export function fieldsOfLabels(labels: string[]) {
  const value = (prefix: string) =>
    labels.find((label) => label.startsWith(prefix))?.slice(prefix.length);
  return { Area: value("area:"), Priority: value("priority:") };
}

/**
 * The issue a branch is for: `<type>/<issue>-<topic>`, where the type is that of the issue (`task`,
 * `feature`, `bug`, `epic`), or that of a Conventional Commit, as branches were named before.
 */
export function issueOfBranch(branch: string) {
  const found =
    /^(?:task|feature|bug|epic|feat|fix|refactor|perf|test|docs|chore|build|ci|style)\/(\d+)(?:-|$)/.exec(
      branch,
    );
  return found ? Number(found[1]) : undefined;
}

/** The issues of this repository that a text closes, by the keywords GitHub knows. */
export function issuesClosedBy(text: string, repository: string) {
  const issues = new Set<number>();
  const keyword = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+([\w.-]+\/[\w.-]+)?#(\d+)\b/gi;
  for (const [, repo, number] of text.matchAll(keyword)) {
    if (repo === undefined || repo.toLowerCase() === repository.toLowerCase()) {
      issues.add(Number(number));
    }
  }
  return issues;
}

/**
 * What an event asks: the status to set, on which issues, and whether to close them. With no
 * status, the issues are only added to the project, where its own default applies.
 */
export type Plan =
  | { kind: "issues"; issues: number[]; status?: Status }
  // A new or relabelled issue: into the project, a status if it has none, its fields from labels.
  | { kind: "triage"; issue: number }
  // Every push to dev, staging or main (a fast-forward promotion has no pull request to merge):
  // the whole project is read again from where the code is, so a missed event is made up.
  | { kind: "reconcile" };

type PullRequestEvent = {
  action: string;
  pull_request: {
    number: number;
    draft: boolean;
    merged: boolean;
    body: string | null;
    base: { ref: string };
    head: { ref: string };
  };
};

export function plan(event: string, payload: unknown, repository: string): Plan | undefined {
  if (event === "create") {
    const { ref, ref_type } = payload as { ref: string; ref_type: string };
    const issue = ref_type === "branch" ? issueOfBranch(ref) : undefined;
    return issue === undefined
      ? undefined
      : { kind: "issues", issues: [issue], status: STATUS.inProgress };
  }
  // By hand, to make up a long stretch of missed events.
  if (event === "workflow_dispatch") return { kind: "reconcile" };
  if (event === "issues") {
    const { action, issue } = payload as { action: string; issue: { number: number } };
    // An issue closed by hand is read again with the rest: its parent may now be finished.
    if (action === "closed") return { kind: "reconcile" };
    return ["opened", "reopened", "transferred", "labeled", "unlabeled"].includes(action)
      ? { kind: "triage", issue: issue.number }
      : undefined;
  }
  if (event === "push") {
    const { ref } = payload as { ref: string };
    return ["refs/heads/dev", "refs/heads/staging", "refs/heads/main"].includes(ref)
      ? { kind: "reconcile" }
      : undefined;
  }
  if (event !== "pull_request") return undefined;
  const { action, pull_request: pr } = payload as PullRequestEvent;
  const merged = action === "closed" && pr.merged;
  if (pr.base.ref === "dev") {
    const issues = new Set(issuesClosedBy(pr.body ?? "", repository));
    const ofBranch = issueOfBranch(pr.head.ref);
    if (ofBranch !== undefined) issues.add(ofBranch);
    if (issues.size === 0) return undefined;
    // A merge is a push to dev: the reconciliation that follows it says On dev.
    if (merged) return undefined;
    const opened = ["opened", "reopened", "ready_for_review"].includes(action);
    // A draft is still in progress; a pull request closed without a merge changes nothing.
    if (opened && !pr.draft)
      return { kind: "issues", issues: [...issues], status: STATUS.inReview };
    return undefined;
  }
  return undefined;
}

async function graphql<T>(token: string, query: string, variables: Record<string, unknown>) {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const result = (await response.json()) as { data?: T; errors?: { message: string }[] };
  if (!response.ok || result.errors || !result.data) {
    throw new Error(`GitHub GraphQL: ${JSON.stringify(result.errors ?? response.status)}`);
  }
  return result.data;
}

async function rest<T>(token: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`https://api.github.com/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
    },
  });
  if (!response.ok) throw new Error(`GitHub ${path}: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

/** A field an issue's labels can fill: a single select (its options) or a text field. */
type Field = { id: string; options?: Map<string, string> };

type Context = {
  repository: string;
  token: string;
  projectToken: string;
  project: {
    id: string;
    number: number;
    field: string;
    options: Map<string, string>;
    fields: Map<string, Field>;
  };
  /** The issue fields of the organization, by name: their id and option names. */
  issueFields: Map<string, IssueField>;
};

type IssueField = { id: number; options: string[] };

/**
 * The issue fields of the organization (Priority is one, set on the issue itself, not in the
 * project). Reading them needs the Issue Fields permission of PROJECT_TOKEN: without it, they are
 * left as they are.
 */
async function loadIssueFields(token: string, owner: string) {
  const fields = new Map<string, IssueField>();
  try {
    const found = await rest<{ id: number; name: string; options?: { name: string }[] }[]>(
      token,
      `orgs/${owner}/issue-fields`,
    );
    for (const field of found) {
      fields.set(field.name, { id: field.id, options: field.options?.map((o) => o.name) ?? [] });
    }
  } catch (error) {
    console.log(`The issue fields of ${owner} cannot be read: ${String(error)}`);
  }
  return fields;
}

/** The number of the open project of the organization named Roadmap, whatever its case. */
async function findRoadmap(token: string, owner: string) {
  const data = await graphql<{
    organization: { projectsV2: { nodes: { number: number; title: string; closed: boolean }[] } };
  }>(
    token,
    `
      query ($owner: String!) {
        organization(login: $owner) {
          projectsV2(first: 20, query: "Roadmap") {
            nodes {
              number
              title
              closed
            }
          }
        }
      }
    `,
    { owner },
  );
  const found = data.organization.projectsV2.nodes.find(
    (project) => !project.closed && project.title.trim().toLowerCase() === "roadmap",
  );
  if (!found) throw new Error(`No open project named Roadmap in ${owner}`);
  return found.number;
}

async function loadProject(token: string, owner: string, number: number) {
  const data = await graphql<{
    organization: {
      projectV2: {
        id: string;
        field: { id: string; options: { id: string; name: string }[] } | null;
        fields: {
          nodes: {
            id?: string;
            name?: string;
            dataType?: string;
            options?: { id: string; name: string }[];
          }[];
        };
      } | null;
    };
  }>(
    token,
    `
      query ($owner: String!, $number: Int!) {
        organization(login: $owner) {
          projectV2(number: $number) {
            id
            field(name: "Status") {
              ... on ProjectV2SingleSelectField {
                id
                options {
                  id
                  name
                }
              }
            }
            fields(first: 50) {
              nodes {
                ... on ProjectV2Field {
                  id
                  name
                  dataType
                }
                ... on ProjectV2SingleSelectField {
                  id
                  name
                  options {
                    id
                    name
                  }
                }
              }
            }
          }
        }
      }
    `,
    { owner, number },
  );
  const project = data.organization.projectV2;
  if (!project?.field) throw new Error(`No project ${number} with a Status field in ${owner}`);
  const fields = new Map<string, Field>();
  for (const field of project.fields.nodes) {
    if (!field.id || !field.name) continue;
    if (field.options) {
      const options = new Map(field.options.map((option) => [simple(option.name), option.id]));
      fields.set(field.name, { id: field.id, options });
    } else if (field.dataType === "TEXT") {
      fields.set(field.name, { id: field.id });
    }
  }
  return {
    id: project.id,
    field: project.field.id,
    options: new Map(project.field.options.map((option) => [option.name, option.id])),
    fields,
  };
}

/** An option name as a label would say it: `High` and `🔥 high` are `priority:high`. */
function simple(name: string) {
  return name.toLowerCase().replaceAll(/[^a-z0-9]/g, "");
}

type Issue = {
  id: string;
  number: number;
  state: string;
  issueType: { name: string } | null;
  labels: { nodes: { name: string }[] };
  parent: { number: number; subIssuesSummary: { total: number; completed: number } } | null;
};

async function readIssue(context: Context, number: number) {
  const [owner, name] = context.repository.split("/");
  const data = await graphql<{ repository: { issue: Issue | null } }>(
    context.token,
    `
      query ($owner: String!, $name: String!, $number: Int!) {
        repository(owner: $owner, name: $name) {
          issue(number: $number) {
            id
            number
            state
            issueType {
              name
            }
            labels(first: 50) {
              nodes {
                name
              }
            }
            parent {
              number
              subIssuesSummary {
                total
                completed
              }
            }
          }
        }
      }
    `,
    { owner, name, number },
  );
  return data.repository.issue;
}

/** The item of an issue in the project, and its status; adding one already there returns it. */
async function addItem(context: Context, issue: Issue) {
  const added = await graphql<{
    addProjectV2ItemById: {
      item: { id: string; fieldValueByName: { name?: string } | null };
    };
  }>(
    context.projectToken,
    `
      mutation ($project: ID!, $content: ID!) {
        addProjectV2ItemById(input: { projectId: $project, contentId: $content }) {
          item {
            id
            fieldValueByName(name: "Status") {
              ... on ProjectV2ItemFieldSingleSelectValue {
                name
              }
            }
          }
        }
      }
    `,
    { project: context.project.id, content: issue.id },
  );
  const item = added.addProjectV2ItemById.item;
  return { id: item.id, status: item.fieldValueByName?.name };
}

type Value = { singleSelectOptionId: string } | { text: string };

async function setValue(context: Context, item: string, field: string, value: Value) {
  await graphql(
    context.projectToken,
    `
      mutation ($project: ID!, $item: ID!, $field: ID!, $value: ProjectV2FieldValue!) {
        updateProjectV2ItemFieldValue(
          input: { projectId: $project, itemId: $item, fieldId: $field, value: $value }
        ) {
          projectV2Item {
            id
          }
        }
      }
    `,
    { project: context.project.id, item, field, value },
  );
}

/**
 * A new or relabelled issue: into the project, the status of its type if it has none yet (a
 * status set by hand or by its branch stays), and its Area and Priority from its labels (Priority
 * also in the issue field of the organization): the text
 * of the label in a text field, the option of the same name in a single select. A label with no
 * such option leaves the field as it is.
 */
async function triage(context: Context, issue: Issue) {
  const item = await addItem(context, issue);
  if (!item.status) {
    const status = defaultStatus(issue.issueType?.name);
    const option = context.project.options.get(status);
    if (option) {
      await setValue(context, item.id, context.project.field, { singleSelectOptionId: option });
    }
  }
  const values = fieldsOfLabels(issue.labels.nodes.map((label) => label.name));
  for (const [name, value] of Object.entries(values)) {
    const field = context.project.fields.get(name);
    if (!field || !value) continue;
    if (!field.options) {
      await setValue(context, item.id, field.id, { text: value });
      continue;
    }
    const option = field.options.get(simple(value));
    if (option) await setValue(context, item.id, field.id, { singleSelectOptionId: option });
  }
  // The token of the workflow writes the value of an issue field, as it writes the issue.
  const priority = context.issueFields.get("Priority");
  const option =
    values.Priority && priority?.options.find((name) => simple(name) === simple(values.Priority!));
  if (priority && option) {
    await rest(
      context.token,
      `repos/${context.repository}/issues/${issue.number}/issue-field-values`,
      {
        method: "POST",
        body: JSON.stringify({ issue_field_values: [{ field_id: priority.id, value: option }] }),
      },
    );
  }
}

async function setStatus(context: Context, issue: Issue, status?: Status) {
  const option = status && context.project.options.get(status);
  if (status && !option) throw new Error(`The Status field has no option "${status}"`);
  const item = await addItem(context, issue);
  if (option)
    await setValue(context, item.id, context.project.field, { singleSelectOptionId: option });
}

/** The statuses in the order an issue goes through them. */
export const ORDER: string[] = [
  STATUS.idea,
  STATUS.planned,
  STATUS.ready,
  STATUS.inProgress,
  STATUS.inReview,
  STATUS.onDev,
  STATUS.onStaging,
  STATUS.released,
];
export const rankOf = (status: string | undefined) => (status ? ORDER.indexOf(status) : -1);

/** Where merged code stands: in main, in staging, or only in dev. */
export function levelOf(inStaging: boolean, inMain: boolean): Status {
  if (inMain) return STATUS.released;
  return inStaging ? STATUS.onStaging : STATUS.onDev;
}

/**
 * The status of an epic or a feature from those of its sub-issues: the lowest of them once all
 * are at least On dev (On dev, On staging, Released), In progress as soon as one is past Ready,
 * and none otherwise (it stays as it is).
 */
export function parentStatus(children: (string | undefined)[]): Status | undefined {
  if (children.length === 0) return undefined;
  const ranks = children.map(rankOf);
  const lowest = Math.min(...ranks);
  if (lowest >= rankOf(STATUS.onDev)) return ORDER[lowest] as Status;
  return Math.max(...ranks) >= rankOf(STATUS.inProgress) ? STATUS.inProgress : undefined;
}

/**
 * The status of a parent without its sub-issues closed by hand, which no pull request places: an
 * epic whose last sub-issue was closed that way stayed On dev for ever, though all its code was on
 * staging. If every sub-issue was closed by hand, they speak for it.
 */
export function parentStatusPlaced(
  all: { status: string | undefined; byHand: boolean; givenUp?: boolean }[],
) {
  // A sub-issue given up (closed as not planned) has no code to wait for, whatever its status.
  const children = all.filter((child) => !child.givenUp);
  const placed = children.filter((child) => !child.byHand);
  return parentStatus((placed.length > 0 ? placed : children).map((child) => child.status));
}

/** The issues a text only takes part in (`Part of #12`): their work is not finished by it. */
export function issuesPartOf(text: string, repository: string) {
  const issues = new Set<number>();
  const keyword = /\b(?:part of|towards|refs?):?\s+([\w.-]+\/[\w.-]+)?#(\d+)\b/gi;
  for (const [, repo, number] of text.matchAll(keyword)) {
    if (repo === undefined || repo.toLowerCase() === repository.toLowerCase()) {
      issues.add(Number(number));
    }
  }
  return issues;
}

type Item = {
  id: string;
  status?: string;
  state: string;
  /** Why the issue is closed: `NOT_PLANNED` is an issue given up, not one that is done. */
  reason?: string;
  type?: string;
};

/** The items of the project, by issue number. */
async function loadItems(context: Context, owner: string, number: number) {
  const items = new Map<number, Item>();
  let cursor: string | null = null;
  for (;;) {
    const page: {
      organization: {
        projectV2: {
          items: {
            pageInfo: { hasNextPage: boolean; endCursor: string };
            nodes: {
              id: string;
              content: {
                number?: number;
                state?: string;
                stateReason?: string | null;
                issueType?: { name: string };
              } | null;
              fieldValueByName: { name: string } | null;
            }[];
          };
        };
      };
    } = await graphql(
      context.projectToken,
      `
        query ($owner: String!, $number: Int!, $cursor: String) {
          organization(login: $owner) {
            projectV2(number: $number) {
              items(first: 100, after: $cursor) {
                pageInfo {
                  hasNextPage
                  endCursor
                }
                nodes {
                  id
                  content {
                    ... on Issue {
                      number
                      state
                      stateReason
                      issueType {
                        name
                      }
                    }
                  }
                  fieldValueByName(name: "Status") {
                    ... on ProjectV2ItemFieldSingleSelectValue {
                      name
                    }
                  }
                }
              }
            }
          }
        }
      `,
      { owner, number, cursor },
    );
    for (const node of page.organization.projectV2.items.nodes) {
      if (node.content?.number === undefined) continue;
      items.set(node.content.number, {
        id: node.id,
        status: node.fieldValueByName?.name,
        state: node.content.state ?? "",
        reason: node.content.stateReason ?? undefined,
        type: node.content.issueType?.name,
      });
    }
    if (!page.organization.projectV2.items.pageInfo.hasNextPage) return items;
    cursor = page.organization.projectV2.items.pageInfo.endCursor;
  }
}

/** Whether a commit is in a branch of the remote: the checkout has the whole history. */
function reaches(sha: string, branch: string) {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", sha, `origin/${branch}`], {
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the project again from where the code is, so that a missed event (a promotion is a
 * fast-forward, with no pull request) is made up: every open issue is in the project; an issue
 * that a pull request merged in dev finishes is closed and takes the status of the furthest branch
 * its pull requests all reached (the lowest, if it has several); an epic or a feature follows its
 * sub-issues. A status only goes up, and a closed parent is a parent whose sub-issues are closed.
 */
async function reconcile(context: Context) {
  const [owner] = context.repository.split("/");
  const items = await loadItems(context, owner!, context.project.number);

  // Every open issue is in the project.
  for (let page = 1; ; page++) {
    const found = await rest<{ number: number; pull_request?: unknown }[]>(
      context.token,
      `repos/${context.repository}/issues?state=open&per_page=100&page=${page}`,
    );
    for (const { number, pull_request } of found) {
      if (pull_request || items.has(number)) continue;
      const issue = await readIssue(context, number);
      if (!issue) continue;
      await triage(context, issue);
      const item = await addItem(context, issue);
      items.set(number, {
        id: item.id,
        status: item.status,
        state: "OPEN",
        type: issue.issueType?.name,
      });
      console.log(`#${number}: in the project`);
    }
    if (found.length < 100) break;
  }

  // What the merged pull requests of dev give each issue.
  const wanted = new Map<number, { status: Status; close: boolean }>();
  for (let page = 1; ; page++) {
    const pulls = await rest<
      {
        merged_at: string | null;
        merge_commit_sha: string | null;
        body: string | null;
        head: { ref: string };
      }[]
    >(
      context.token,
      `repos/${context.repository}/pulls?state=closed&base=dev&per_page=100&page=${page}`,
    );
    for (const pr of pulls) {
      if (!pr.merged_at || !pr.merge_commit_sha) continue;
      const body = pr.body ?? "";
      const partOf = issuesPartOf(body, context.repository);
      const issues = new Set(issuesClosedBy(body, context.repository));
      const ofBranch = issueOfBranch(pr.head.ref);
      if (ofBranch !== undefined) issues.add(ofBranch);
      const level = levelOf(
        reaches(pr.merge_commit_sha, "staging"),
        reaches(pr.merge_commit_sha, "main"),
      );
      const closes = issuesClosedBy(body, context.repository);
      for (const issue of issues) {
        // A pull request that only takes part in an issue does not finish it: it is In progress,
        // unless the issue has been closed as done (a series of "Part of" pull requests has no
        // last one that closes it, so it is closed by hand).
        const item = items.get(issue);
        const done = item?.state === "CLOSED" && item.reason !== "NOT_PLANNED";
        const finishes = closes.has(issue) || !partOf.has(issue) || done;
        const status = finishes ? level : STATUS.inProgress;
        const known = wanted.get(issue);
        // The lowest of the pull requests of an issue: a later one may not be on staging yet.
        wanted.set(issue, {
          status: known && rankOf(known.status) < rankOf(status) ? known.status : status,
          close: finishes && (known?.close ?? true),
        });
      }
    }
    if (pulls.length < 100) break;
  }

  const statusOf = new Map<number, string | undefined>();
  const set = async (number: number, status: string) => {
    const item = items.get(number);
    if (!item) return;
    const current = statusOf.get(number) ?? item.status;
    if (current === STATUS.released || rankOf(status) <= rankOf(current)) return;
    const option = context.project.options.get(status);
    if (!option) throw new Error(`The Status field has no option "${status}"`);
    await setValue(context, item.id, context.project.field, { singleSelectOptionId: option });
    statusOf.set(number, status);
    console.log(`#${number}: ${current ?? "(none)"} → ${status}`);
  };
  const close = async (number: number) => {
    const item = items.get(number);
    if (!item || item.state !== "OPEN") return;
    await rest(context.token, `repos/${context.repository}/issues/${number}`, {
      method: "PATCH",
      body: JSON.stringify({ state: "closed", state_reason: "completed" }),
    });
    item.state = "CLOSED";
    console.log(`#${number}: closed`);
  };

  for (const [number, { status, close: done }] of wanted) {
    if (!items.has(number)) continue;
    await set(number, status);
    if (done) await close(number);
  }

  // An issue closed as done with no pull request that names it (closed by hand, or by a pull
  // request that did not name it) is at least On dev. It says nothing of where the code is, so
  // its parent does not wait for it below: it takes the status of its siblings instead.
  const byHand = new Set<number>();
  for (const [number, item] of items) {
    if (item.state === "CLOSED" && item.reason !== "NOT_PLANNED" && !wanted.has(number)) {
      byHand.add(number);
      await set(number, STATUS.onDev);
    }
  }

  // Features before epics, so that an epic reads the features' new statuses.
  for (const type of ["Feature", "Epic"]) {
    for (const [number, item] of items) {
      if (item.type !== type) continue;
      const children = await rest<
        { number: number; state: string; state_reason?: string | null }[]
      >(context.token, `repos/${context.repository}/issues/${number}/sub_issues?per_page=100`);
      if (children.length === 0) continue;
      const status = parentStatusPlaced(
        children.map((child) => ({
          status: statusOf.get(child.number) ?? items.get(child.number)?.status,
          byHand: byHand.has(child.number),
          // Read from the issue itself: a sub-issue given up may have left the project, so that
          // `items` no longer knows it.
          givenUp: child.state === "closed" && child.state_reason === "not_planned",
        })),
      );
      if (status) {
        await set(number, status);
        for (const child of children) {
          if (byHand.has(child.number)) await set(child.number, status);
        }
      }
      const open = children.some(
        (child) => (items.get(child.number)?.state ?? child.state.toUpperCase()) === "OPEN",
      );
      if (!open) await close(number);
    }
  }
}

async function main() {
  const env = process.env;
  const repository = env.GITHUB_REPOSITORY!;
  const payload = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH!, "utf8"));
  const todo = plan(env.GITHUB_EVENT_NAME!, payload, repository);
  if (!todo) {
    console.log("Nothing to move.");
    return;
  }
  if (!env.PROJECT_TOKEN) {
    console.log("No PROJECT_TOKEN: the Roadmap project is not set up here.");
    return;
  }
  const [owner] = repository.split("/");
  // The variable is only needed if the organization has another project named Roadmap.
  const number = env.PROJECT_NUMBER
    ? Number(env.PROJECT_NUMBER)
    : await findRoadmap(env.PROJECT_TOKEN, owner!);
  const context: Context = {
    repository,
    token: env.GITHUB_TOKEN!,
    projectToken: env.PROJECT_TOKEN!,
    project: { ...(await loadProject(env.PROJECT_TOKEN, owner!, number)), number },
    issueFields: await loadIssueFields(env.PROJECT_TOKEN, owner!),
  };
  if (todo.kind === "reconcile") {
    await reconcile(context);
    return;
  }
  if (todo.kind === "triage") {
    const issue = await readIssue(context, todo.issue);
    if (issue) await triage(context, issue);
    console.log(`#${todo.issue}: triaged`);
    return;
  }
  for (const number of todo.issues) {
    const issue = await readIssue(context, number);
    if (issue) await setStatus(context, issue, todo.status);
    console.log(`#${number}: ${todo.status ?? "in the project"}`);
  }
}

if (import.meta.main) {
  await main();
}
