/**
 * One-off: sets the status of the issues of the Roadmap project from where their code is now, On
 * dev (merged in dev) or On staging (also in staging), never lowering a status and never touching
 * Released. A feature or epic follows the lowest of its sub-issues. Dry run unless APPLY=1.
 */
import { issueOfBranch, issuesClosedBy, STATUS } from "./project-status.ts";

const repository = process.env.GITHUB_REPOSITORY!;
const [owner] = repository.split("/");
const apply = process.env.APPLY === "1";
const rank = [
  STATUS.idea,
  STATUS.planned,
  STATUS.ready,
  STATUS.inProgress,
  STATUS.inReview,
  STATUS.onDev,
  STATUS.onStaging,
  STATUS.released,
] as string[];

async function rest<T>(path: string): Promise<T> {
  const response = await fetch(`https://api.github.com/${path}`, {
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
    },
  });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return (await response.json()) as T;
}

async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.PROJECT_TOKEN}` },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await response.json()) as { data?: T; errors?: unknown };
  if (!body.data) throw new Error(JSON.stringify(body.errors));
  return body.data;
}

const number = Number(process.env.PROJECT_NUMBER || 5);
const project = (
  await graphql<{
    organization: {
      projectV2: {
        id: string;
        field: { id: string; options: { id: string; name: string }[] };
      };
    };
  }>(
    `query ($owner: String!, $number: Int!) {
      organization(login: $owner) { projectV2(number: $number) { id
        field(name: "Status") { ... on ProjectV2SingleSelectField { id options { id name } } } } }
    }`,
    { owner, number },
  )
).organization.projectV2;

// The items of the project: issue number → item and current status.
const items = new Map<number, { id: string; status?: string; state: string; type?: string }>();
let cursor: string | null = null;
for (;;) {
  const page: {
    organization: {
      projectV2: {
        items: {
          pageInfo: { hasNextPage: boolean; endCursor: string };
          nodes: {
            id: string;
            content: { number?: number; state?: string; issueType?: { name: string } } | null;
            fieldValueByName: { name: string } | null;
          }[];
        };
      };
    };
  } = await graphql(
    `query ($owner: String!, $number: Int!, $cursor: String) {
      organization(login: $owner) { projectV2(number: $number) {
        items(first: 100, after: $cursor) { pageInfo { hasNextPage endCursor } nodes { id
          content { ... on Issue { number state issueType { name } } }
          fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } } } } } }
    }`,
    { owner, number, cursor },
  );
  for (const node of page.organization.projectV2.items.nodes) {
    if (node.content?.number === undefined) continue;
    items.set(node.content.number, {
      id: node.id,
      status: node.fieldValueByName?.name,
      state: node.content.state ?? "",
      type: node.content.issueType?.name,
    });
  }
  if (!page.organization.projectV2.items.pageInfo.hasNextPage) break;
  cursor = page.organization.projectV2.items.pageInfo.endCursor;
}

// What each issue has reached, by its merged pull requests to dev.
const inStaging = new Map<string, boolean>();
async function reachedStaging(sha: string) {
  if (!inStaging.has(sha)) {
    const { status } = await rest<{ status: string }>(`repos/${repository}/compare/${sha}...staging`);
    inStaging.set(sha, status === "ahead" || status === "identical");
  }
  return inStaging.get(sha)!;
}

const wanted = new Map<number, string>();
for (let page = 1; ; page++) {
  const pulls = await rest<
    {
      number: number;
      merged_at: string | null;
      merge_commit_sha: string | null;
      body: string | null;
      head: { ref: string };
    }[]
  >(`repos/${repository}/pulls?state=closed&base=dev&per_page=100&page=${page}`);
  for (const pr of pulls) {
    if (!pr.merged_at || !pr.merge_commit_sha) continue;
    const issues = new Set(issuesClosedBy(pr.body ?? "", repository));
    const ofBranch = issueOfBranch(pr.head.ref);
    if (ofBranch !== undefined) issues.add(ofBranch);
    const level = (await reachedStaging(pr.merge_commit_sha)) ? STATUS.onStaging : STATUS.onDev;
    for (const issue of issues) {
      const known = wanted.get(issue);
      // The lowest of the pull requests of an issue: a later one may not be on staging yet.
      if (!known || rank.indexOf(level) < rank.indexOf(known)) wanted.set(issue, level);
    }
  }
  if (pulls.length < 100) break;
}

// A parent follows the lowest of its sub-issues, once all of them are at least On dev.
const current = (issue: number) => wanted.get(issue) ?? items.get(issue)?.status ?? "";
for (const [parent, item] of items) {
  if (item.type !== "Epic" && item.type !== "Feature") continue;
  const children = await rest<{ number: number }[]>(
    `repos/${repository}/issues/${parent}/sub_issues?per_page=100`,
  );
  if (children.length === 0) continue;
  const lowest = Math.min(...children.map((child) => rank.indexOf(current(child.number))));
  if (lowest >= rank.indexOf(STATUS.onDev)) wanted.set(parent, rank[lowest]!);
}

for (const pair of (process.env.SET ?? "").split(",").filter(Boolean)) {
  const [issue, status] = pair.split("=");
  wanted.set(Number(issue), status!);
}
let changes = 0;
for (const [issue, status] of [...wanted].sort((a, b) => a[0] - b[0])) {
  const item = items.get(issue);
  if (!item) {
    console.log(`#${issue}: not in the project, left`);
    continue;
  }
  const from = item.status ?? "(none)";
  const forced = (process.env.FORCE ?? "").split(",").map(Number).includes(issue);
  if (forced ? from !== STATUS.released : from === STATUS.released || rank.indexOf(status) <= rank.indexOf(from)) continue;
  changes++;
  console.log(`#${issue}: ${from} → ${status}${apply ? "" : " (dry run)"}`);
  if (!apply) continue;
  const option = project.field.options.find((candidate) => candidate.name === status);
  await graphql(
    `mutation ($project: ID!, $item: ID!, $field: ID!, $value: ProjectV2FieldValue!) {
      updateProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field, value: $value }) { projectV2Item { id } }
    }`,
    {
      project: project.id,
      item: item.id,
      field: project.field.id,
      value: { singleSelectOptionId: option!.id },
    },
  );
}
console.log(`${changes} statuses ${apply ? "set" : "to set"}`);
