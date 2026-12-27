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
 * GitHub runs the `issues` events, and a run by hand, only from the workflow file of the default
 * branch, and it can lose or delay any other event. So no event is needed for the project to be
 * right: every push to `dev`, `staging` or `main` places each open issue again (`reconcile`).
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
 * The status to give an issue whose work has not started, or none to leave it. The project puts
 * every issue it receives in Idea by itself (its workflow "Item added to project"), so Idea on an
 * issue with a type is not a choice: an idea to discuss is an issue with no type.
 */
export function startingStatus(
  current: string | undefined,
  type: string | null | undefined,
): Status | undefined {
  const status = defaultStatus(type);
  return (!current || current === STATUS.idea) && status !== current ? status : undefined;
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
    state?: string;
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
    const partOf = issuesPartOf(pr.body ?? "", repository);
    if (ofBranch !== undefined && !partOf.has(ofBranch)) issues.add(ofBranch);
    if (issues.size === 0) return undefined;
    // A merge is a push to dev: the reconciliation that follows it says On dev.
    if (merged) return undefined;
    // Edited: `Closes #n` is often added once the pull request is open.
    const opened =
      ["opened", "reopened", "ready_for_review", "edited"].includes(action) &&
      pr.state !== "closed";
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

/** A sub-issue, as GitHub gives it with its parent. */
type Child = { number: number; state: string; stateReason: string | null; closedAt: string | null };

type Issue = {
  id: string;
  number: number;
  state: string;
  stateReason: string | null;
  issueType: { name: string } | null;
  labels: { nodes: { name: string }[] };
  subIssues: { nodes: Child[] };
  parent: { number: number; subIssuesSummary: { total: number; completed: number } } | null;
};

/** The sub-issues of an issue, in a query: the first hundred. */
const SUB_ISSUES = "subIssues(first: 100) { nodes { number state stateReason closedAt } }";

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
            stateReason
            issueType {
              name
            }
            labels(first: 50) {
              nodes {
                name
              }
            }
            ${SUB_ISSUES}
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
 * A new or relabelled issue: into the project, the status of its type if its work has not started
 * (`startingStatus`), and its Area and Priority from its labels (Priority
 * also in the issue field of the organization): the text
 * of the label in a text field, the option of the same name in a single select. A label with no
 * such option leaves the field as it is.
 */
async function triage(context: Context, issue: Issue) {
  const item = await addItem(context, issue);
  const status = startingStatus(item.status, issue.issueType?.name);
  if (status) {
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
    // One field that cannot be written must not stop the reading of the whole project.
    try {
      await rest(
        context.token,
        `repos/${context.repository}/issues/${issue.number}/issue-field-values`,
        {
          method: "POST",
          body: JSON.stringify({ issue_field_values: [{ field_id: priority.id, value: option }] }),
        },
      );
    } catch (error) {
      console.log(`#${issue.number}: its Priority cannot be written: ${String(error)}`);
    }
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

/** A pull request to `dev`, open or merged, with where its code is once merged. */
export type Pull = {
  body: string;
  branch: string;
  draft: boolean;
  mergedAt?: string;
  level?: Status;
};

/** What the pull requests say of an issue: its status, and whether they finish it. */
export type Claim = { status: Status; close: boolean; partial: boolean };

/**
 * What the pull requests to `dev` say of each issue they name. One that finishes the issue
 * (`Closes #n`, or the branch of the issue) puts it In review while it is open, then where its code
 * is once merged, and closes it. One that only takes part in it (`Part of #n`), or a draft, says it
 * is In progress. The lowest wins if there are several, but a part already merged, or a pull
 * request merged before the issue was reopened, only counts when nothing else speaks: it must not
 * hold back the one that finishes the issue.
 */
export function claimsOf(
  pulls: Pull[],
  issues: ReadonlyMap<number, { state: string; reason?: string; reopenedAt?: string }>,
  repository: string,
) {
  const claims = new Map<number, Claim>();
  const started = new Set<number>();
  for (const pull of pulls) {
    const closes = issuesClosedBy(pull.body, repository);
    const partOf = issuesPartOf(pull.body, repository);
    const ofBranch = issueOfBranch(pull.branch);
    const named = new Set([...closes, ...(ofBranch === undefined ? [] : [ofBranch])]);
    // A closed issue is placed by the pull requests that finished it, not by those around it.
    for (const number of partOf) if (issues.get(number)?.state === "OPEN") named.add(number);
    for (const number of named) {
      const issue = issues.get(number);
      if (!issue) continue;
      const closed = issue.state === "CLOSED";
      // An open pull request says nothing of an issue that is closed already.
      if (closed && !pull.mergedAt) continue;
      // A series of "Part of" pull requests has no last one that closes the issue, so it is closed
      // by hand: it is done then, and each of them says where its code is.
      const done = closed && issue.reason !== "NOT_PLANNED";
      const finishes =
        !pull.draft &&
        !isBefore(pull.mergedAt, issue.reopenedAt) &&
        (closes.has(number) || (number === ofBranch && !partOf.has(number)) || done);
      if (!finishes && pull.mergedAt !== undefined) {
        started.add(number);
        continue;
      }
      const status = finishes ? (pull.level ?? STATUS.inReview) : STATUS.inProgress;
      const known = claims.get(number);
      claims.set(number, {
        status: known && rankOf(known.status) < rankOf(status) ? known.status : status,
        close: finishes && pull.mergedAt !== undefined && (known?.close ?? true),
        partial: !finishes || (known?.partial ?? false),
      });
    }
  }
  for (const number of started) {
    if (!claims.has(number)) {
      claims.set(number, { status: STATUS.inProgress, close: false, partial: true });
    }
  }
  return claims;
}

/** Whether both dates are known, and the first one is earlier. */
function isBefore(date: string | undefined, other: string | undefined) {
  return date !== undefined && other !== undefined && Date.parse(date) < Date.parse(other);
}

/**
 * Whether the sub-issues finish their parent: all are closed, and at least one since the parent was
 * last reopened. A parent reopened over closed sub-issues has something left that none of them says.
 */
export function childrenFinish(
  children: { closed: boolean; closedAt?: string }[],
  reopenedAt: string | undefined,
) {
  if (children.length === 0 || children.some((child) => !child.closed)) return false;
  return (
    reopenedAt === undefined || children.some((child) => !isBefore(child.closedAt, reopenedAt))
  );
}

/**
 * Where an open issue belongs, or none to leave it. Its status follows what is true now, down as
 * well as up: a pull request closed without a merge, or an issue reopened, puts it back. A parent
 * follows its sub-issues, or its own pull request if that one is further.
 */
export function statusOfOpen(
  issue: { status?: string; type?: string },
  claim: Claim | undefined,
  ofChildren: Status | undefined,
  isParent: boolean,
): Status | undefined {
  const own = isParent && claim?.partial ? undefined : claim?.status;
  const known = rankOf(own) > rankOf(ofChildren) ? own : ofChildren;
  if (known) return known;
  // Nothing backs a status past In progress any more, but the work did start.
  if (rankOf(issue.status) > rankOf(STATUS.inProgress)) return STATUS.inProgress;
  return startingStatus(issue.status, issue.type);
}

type Item = {
  id: string;
  status?: string;
  state: string;
  /** Why the issue is closed: `NOT_PLANNED` is an issue given up, not one that is done. */
  reason?: string;
  /** When an open issue was last reopened. */
  reopenedAt?: string;
  type?: string;
  labels: string[];
  area?: string;
  /** Its sub-issues, the first hundred. */
  children: Child[];
};

/**
 * The items of the project, by issue number, each with its sub-issues: asked one parent at a time,
 * they were 245 requests of the 260 a run made, and used up the quota that the review gate and
 * the queue share.
 */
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
                labels?: { nodes: { name: string }[] };
                subIssues?: { nodes: Child[] };
              } | null;
              fieldValueByName: { name: string } | null;
              area: { text?: string; name?: string } | null;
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
                      labels(first: 50) {
                        nodes {
                          name
                        }
                      }
                      ${SUB_ISSUES}
                    }
                  }
                  fieldValueByName(name: "Status") {
                    ... on ProjectV2ItemFieldSingleSelectValue {
                      name
                    }
                  }
                  area: fieldValueByName(name: "Area") {
                    ... on ProjectV2ItemFieldTextValue {
                      text
                    }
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
        labels: node.content.labels?.nodes.map((label) => label.name) ?? [],
        area: node.area?.text ?? node.area?.name,
        children: node.content.subIssues?.nodes ?? [],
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

/** When an issue was last reopened: a pull request merged before that no longer finishes it. */
async function reopenedAt(context: Context, number: number) {
  let last: string | undefined;
  for (let page = 1; ; page++) {
    const events = await rest<{ event: string; created_at: string }[]>(
      context.token,
      `repos/${context.repository}/issues/${number}/events?per_page=100&page=${page}`,
    );
    for (const { event, created_at } of events) if (event === "reopened") last = created_at;
    if (events.length < 100) return last;
  }
}

/** Every pull request to dev that is open or merged. */
async function loadPulls(context: Context) {
  const pulls: Pull[] = [];
  for (let page = 1; ; page++) {
    const found = await rest<
      {
        state: string;
        draft?: boolean;
        merged_at: string | null;
        merge_commit_sha: string | null;
        body: string | null;
        head: { ref: string };
      }[]
    >(
      context.token,
      `repos/${context.repository}/pulls?state=all&base=dev&per_page=100&page=${page}`,
    );
    for (const pr of found) {
      const merged = pr.merged_at !== null && pr.merge_commit_sha !== null;
      if (!merged && pr.state !== "open") continue;
      pulls.push({
        body: pr.body ?? "",
        branch: pr.head.ref,
        draft: !merged && (pr.draft ?? false),
        ...(merged && {
          mergedAt: pr.merged_at!,
          level: levelOf(
            reaches(pr.merge_commit_sha!, "staging"),
            reaches(pr.merge_commit_sha!, "main"),
          ),
        }),
      });
    }
    if (found.length < 100) return pulls;
  }
}

/** Whether the Area of an item is not the one its labels give, and can be written. */
function areaIsBehind(context: Context, item: Item) {
  const area = fieldsOfLabels(item.labels).Area;
  const field = context.project.fields.get("Area");
  if (!area || !field || (field.options && !field.options.has(simple(area)))) return false;
  return simple(area) !== simple(item.area ?? "");
}

/**
 * Reads the project again from where the code is, so that a missed event (a promotion is a
 * fast-forward, with no pull request) is made up: every open issue is in the project, with the
 * Area and Priority of its labels; an issue that a pull request merged in dev finishes is closed;
 * each open issue takes the status of `statusOfOpen`; an epic or a feature follows its sub-issues
 * and is closed with the last of them. The status of a closed issue only goes up.
 */
export async function reconcile(context: Context) {
  const [owner] = context.repository.split("/");
  const items = await loadItems(context, owner!, context.project.number);

  // Every open issue is in the project, its fields filled: GitHub adds most of them by itself,
  // with no Area nor Priority.
  for (let page = 1; ; page++) {
    const found = await rest<{ number: number; pull_request?: unknown }[]>(
      context.token,
      `repos/${context.repository}/issues?state=open&per_page=100&page=${page}`,
    );
    for (const { number, pull_request } of found) {
      const known = items.get(number);
      if (pull_request || (known && !areaIsBehind(context, known))) continue;
      const issue = await readIssue(context, number);
      if (!issue) continue;
      await triage(context, issue);
      const item = await addItem(context, issue);
      items.set(number, {
        id: item.id,
        status: item.status,
        state: "OPEN",
        reason: issue.stateReason ?? undefined,
        type: issue.issueType?.name,
        labels: issue.labels.nodes.map((label) => label.name),
        children: issue.subIssues.nodes,
      });
      console.log(`#${number}: ${known ? "its fields follow its labels" : "in the project"}`);
    }
    if (found.length < 100) break;
  }

  for (const [number, item] of items) {
    if (item.state === "OPEN" && item.reason === "REOPENED") {
      item.reopenedAt = await reopenedAt(context, number);
    }
  }

  const claims = claimsOf(await loadPulls(context), items, context.repository);

  const statusOf = new Map<number, string | undefined>();
  const set = async (number: number, status: string) => {
    const item = items.get(number);
    if (!item) return;
    const current = statusOf.get(number) ?? item.status;
    if (current === status) return;
    // An issue closed by this run was open: only one closed before keeps the furthest status.
    if (item.state === "CLOSED" && rankOf(status) < rankOf(current)) return;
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

  const childrenOf = new Map<number, Child[]>();
  for (const [number, item] of items) {
    if (item.type !== "Feature" && item.type !== "Epic") continue;
    if (item.children.length > 0) childrenOf.set(number, item.children);
  }

  // An issue closed as done with no pull request that names it (closed by hand, or by a pull
  // request that did not name it) is at least On dev. It says nothing of where the code is, so
  // its parent does not wait for it below: it takes the status of its siblings instead.
  const byHand = new Set<number>();
  for (const [number, item] of items) {
    const claim = claims.get(number);
    if (item.state === "CLOSED") {
      if (claim) await set(number, claim.status);
      else if (item.reason !== "NOT_PLANNED") {
        byHand.add(number);
        await set(number, STATUS.onDev);
      }
    } else if (!childrenOf.has(number)) {
      const status = statusOfOpen(item, claim, undefined, false);
      if (status) await set(number, status);
      if (claim?.close) await close(number);
    }
  }

  // Features before epics, so that an epic reads the features' new statuses.
  for (const type of ["Feature", "Epic"]) {
    for (const [number, children] of childrenOf) {
      const item = items.get(number)!;
      if (item.type !== type) continue;
      const states = children.map((child) => ({
        closed: (items.get(child.number)?.state ?? child.state) === "CLOSED",
        // None for a sub-issue this run has just closed.
        closedAt: child.closedAt ?? undefined,
      }));
      const finished = childrenFinish(states, item.reopenedAt);
      const placed = parentStatusPlaced(
        children.map((child) => ({
          status: statusOf.get(child.number) ?? items.get(child.number)?.status,
          byHand: byHand.has(child.number),
          // Read from the issue itself: a sub-issue given up may have left the project, so that
          // `items` no longer knows it.
          givenUp: child.state === "CLOSED" && child.stateReason === "NOT_PLANNED",
        })),
      );
      // Reopened over closed sub-issues: they no longer say where the parent is.
      const ofChildren = finished || states.some((child) => !child.closed) ? placed : undefined;
      const status =
        item.state === "OPEN"
          ? statusOfOpen(item, claims.get(number), ofChildren, true)
          : ofChildren;
      if (status) await set(number, status);
      if (placed) {
        for (const child of children) {
          if (byHand.has(child.number)) await set(child.number, placed);
        }
      }
      if (finished || claims.get(number)?.close) await close(number);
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
    // A closed issue is placed by what finished it: a text edited later does not take it back.
    if (!issue || issue.state === "CLOSED") continue;
    await setStatus(context, issue, todo.status);
    console.log(`#${number}: ${todo.status ?? "in the project"}`);
  }
}

if (import.meta.main) {
  await main();
}
