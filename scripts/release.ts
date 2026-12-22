/**
 * Makes a release when a promotion is merged into `main` (`.github/workflows/release.yml`): a
 * tag named by the date, notes made from the Conventional Commits the promotion brings, and a GitHub
 * Release with them. `scripts/release-changelog.ts` then brings the notes to `CHANGELOG.md`.
 */
import { appendFileSync, readFileSync } from "node:fs";

/** The sections of the notes, in their order. The other types concern no one who uses the tool. */
const SECTIONS = [
  ["feat", "✨ Features"],
  ["fix", "🐛 Fixes"],
  ["perf", "⚡ Performance"],
  ["docs", "📚 Documentation"],
] as const;

/** What the scopes of the commits are called for the people who use the tool, in the order shown. */
const AREAS: readonly (readonly [name: string, scopes: readonly string[]])[] = [
  ["Console", ["web"]],
  ["API", ["api", "db", "schemas", "environment-reader"]],
  ["Generated projects", ["generator", "workflow"]],
  ["Reading of the code", ["element-index", "definition"]],
  ["Extensions", ["extensions", "extension-sdk", "app-kinds"]],
  ["Execution and updates", ["executor", "supervisor", "updater", "queue"]],
  ["Command line and MCP", ["cli", "mcp"]],
  ["Desktop application", ["desktop"]],
];

/** The area of a change with no scope, or with one that no area holds. */
const GENERAL = "General";

/** Past this many lines, a section folds them by area. */
const LINES_IN_VIEW = 10;

const HEADER = /^(?<type>[a-z]+)(?:\((?<scope>[^()]*)\))?(?<breaking>!)?: (?<subject>\S.*)$/;

export type Change = { message: string; pullRequest?: number };

/** A commit as GitHub gives it: its first parent is the branch it was made on. */
export type Commit = {
  sha: string;
  commit: { message: string };
  parents: readonly { sha: string }[];
};

/**
 * The pull request that brought each commit to the branch that ends at `head`, by commit, read from
 * the merge commits. Asking GitHub for each commit would spend, on a large promotion, the 1,000
 * calls an hour that the token of a workflow has. A commit rebased onto the branch is not found.
 */
export function pullRequestsByCommit(commits: readonly Commit[], head: string) {
  const bySha = new Map(commits.map((commit) => [commit.sha, commit]));
  const branch: Commit[] = [];
  for (let at = bySha.get(head); at; at = bySha.get(at.parents[0]?.sha ?? "")) branch.push(at);

  const found = new Map<string, number>();
  const seen = new Set<string>();
  // The oldest first: what a merge brought is what the branch did not hold before it.
  for (const { sha, commit, parents } of branch.toReversed()) {
    seen.add(sha);
    const merge = /^Merge pull request #(\d+) |\(#(\d+)\)$/.exec(commit.message.split("\n")[0]!);
    const pullRequest = Number(merge?.[1] ?? merge?.[2]);
    if (pullRequest) found.set(sha, pullRequest);
    const brought = parents.slice(1).map((parent) => parent.sha);
    for (let next = brought.pop(); next; next = brought.pop()) {
      const one = bySha.get(next);
      if (!one || seen.has(next)) continue;
      seen.add(next);
      if (pullRequest) found.set(next, pullRequest);
      brought.push(...one.parents.map((parent) => parent.sha));
    }
  }
  return found;
}

/** The tag of a release on a day: `v2026.12.19`, then `v2026.12.19.2` for a second one. */
export function nextTag(day: Date, existing: ReadonlySet<string>) {
  const base = `v${day.toISOString().slice(0, 10).replaceAll("-", ".")}`;
  if (!existing.has(base)) return base;
  for (let count = 2; ; count++) {
    if (!existing.has(`${base}.${count}`)) return `${base}.${count}`;
  }
}

function areaOf(scope: string | undefined) {
  const first = scope?.split(",")[0]!.trim() ?? "";
  return AREAS.find(([, scopes]) => scopes.includes(first))?.[0] ?? GENERAL;
}

/** The changes of a section, by area: a line each, or folded lists when there are many. */
function listed(areas: ReadonlyMap<string, ReadonlySet<string>>) {
  const named = [...AREAS.map(([name]) => name), GENERAL].flatMap((name) => {
    const lines = areas.get(name);
    return lines ? [{ name, lines: [...lines] }] : [];
  });
  if (named.reduce((count, { lines }) => count + lines.length, 0) <= LINES_IN_VIEW) {
    return named
      .flatMap(({ name, lines }) =>
        lines.map((line) => (name === GENERAL ? `- ${line}` : `- **${name}**: ${line}`)),
      )
      .join("\n");
  }
  return named
    .map(({ name, lines }) => {
      const list = lines.map((line) => `- ${line}`).join("\n");
      // GitHub reads the Markdown inside only after a blank line. The API unfolds this very form
      // for the console, which reads no HTML (apps/api/src/tool/release-notes.ts).
      return `<details>\n<summary><b>${name}</b> (${lines.length})</summary>\n\n${list}\n\n</details>`;
    })
    .join("\n\n");
}

/**
 * The notes of a release, in Markdown: the summary if there is one, then a section per kind, a line
 * per change, said once. The numbers are links written out: GitHub makes one of `#12` in a release,
 * but not in a file.
 */
export function releaseNotes(changes: readonly Change[], repository: string, summary?: string) {
  const kinds = new Map<string, Map<string, Set<string>>>();
  const add = (kind: string, area: string, line: string) => {
    const areas = kinds.get(kind) ?? new Map<string, Set<string>>();
    kinds.set(kind, areas.set(area, (areas.get(area) ?? new Set()).add(line)));
  };
  for (const { message, pullRequest } of changes) {
    const [header = "", ...body] = message.split(/\r?\n/);
    const parsed = HEADER.exec(header.trim());
    if (!parsed) continue;
    const { type, scope, subject } = parsed.groups!;
    const number = pullRequest === undefined ? "" : ` (#${pullRequest})`;
    // The subject of a squashed pull request ends with it already.
    const line = `${subject}${subject!.endsWith(number) ? "" : number}`.replaceAll(
      /\(#(\d+)\)/g,
      `([#$1](https://github.com/${repository}/pull/$1))`,
    );
    add(type!, areaOf(scope), line);
    if (parsed.groups!.breaking || body.some((one) => one.startsWith("BREAKING CHANGE:"))) {
      add("breaking", areaOf(scope), line);
    }
  }
  const sections = [["breaking", "⚠️ Breaking changes"] as const, ...SECTIONS].flatMap(
    ([kind, title]) => {
      const areas = kinds.get(kind);
      return areas ? [`### ${title}\n\n${listed(areas)}`] : [];
    },
  );
  if (sections.length === 0) sections.push("No change for the users of the tool.");
  return [...(summary ? [summary] : []), ...sections].join("\n\n");
}

/**
 * The section `## Summary` of the pull request of a promotion, which opens the notes. It ends at the
 * next section, or at the line that comes before the footer of a tool.
 */
export function summaryOf(description: string | null) {
  const [, after] = (description ?? "")
    .replaceAll("\r\n", "\n")
    .replaceAll(/<!--.*?-->/gs, "")
    .split(/^## Summary *$/m);
  return after?.split(/^(?:## |---$)/m)[0]!.trim() || undefined;
}

const INTRO =
  "# Changelog\n\nEach release of `main`, newest first. Its GitHub Release holds the same notes.\n";

/** The changelog with the section of a release on top; what was there stays below it. */
export function withRelease(changelog: string, tag: string, date: string, notes: string) {
  const section = `## ${tag} (${date})\n\n${notes.replaceAll(/^### /gm, "#### ")}\n`;
  const first = changelog.search(/^## /m);
  const past = first === -1 ? "" : `\n${changelog.slice(first)}`;
  return `${INTRO}\n${section}${past}`;
}

/** Calls the API of GitHub with the token of the workflow. */
export async function github<T>(path: string, init: RequestInit = {}) {
  const response = await fetch(`https://api.github.com/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
    },
  });
  if (!response.ok) throw new Error(`GitHub ${path}: ${response.status} ${await response.text()}`);
  // No content: the answer to a workflow started by name.
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/**
 * The changes that a promotion brought to `main`, read from its merge commit. The commits of its
 * pull request would not do: GitHub gives 250 of them at most.
 */
export async function changesOf(repository: string, merge: string) {
  const { parents } = await github<Commit>(`repos/${repository}/commits/${merge}`);
  const [before, head] = parents;
  if (!before || !head) throw new Error(`${merge} is not the merge commit of a promotion`);

  const commits: Commit[] = [];
  for (let page = 1; ; page++) {
    const compared = await github<{ total_commits: number; commits: Commit[] }>(
      `repos/${repository}/compare/${before.sha}...${head.sha}?per_page=100&page=${page}`,
    );
    commits.push(...compared.commits);
    if (commits.length >= compared.total_commits) break;
    // Notes that miss changes say nothing of it: no release rather than a wrong one.
    if (compared.commits.length === 0) {
      throw new Error(`GitHub gave ${commits.length} of ${compared.total_commits} commits`);
    }
  }

  const known = pullRequestsByCommit(commits, head.sha);
  const changes: Change[] = [];
  for (const { sha, commit } of commits) {
    let pullRequest = known.get(sha);
    // Rebased onto dev, as pull requests were before its merge queue. GitHub also names the open
    // pull requests whose branch holds the commit.
    if (pullRequest === undefined && HEADER.test(commit.message.split("\n")[0]!)) {
      type Pull = { number: number; merged_at: string | null; base: { ref: string } };
      const pulls = await github<Pull[]>(`repos/${repository}/commits/${sha}/pulls`);
      pullRequest = pulls.find((pull) => pull.merged_at && pull.base.ref === "dev")?.number;
    }
    changes.push({ message: commit.message, ...(pullRequest ? { pullRequest } : {}) });
  }
  return changes;
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY!;
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8")) as {
    pull_request: {
      number: number;
      body: string | null;
      merged: boolean;
      merge_commit_sha: string;
      base: { ref: string };
    };
  };
  const promotion = event.pull_request;
  if (!promotion.merged || promotion.base.ref !== "main") return;

  const changes = await changesOf(repository, promotion.merge_commit_sha);

  const tags = await github<{ name: string }[]>(`repos/${repository}/tags?per_page=100`);
  const tag = nextTag(new Date(), new Set(tags.map((one) => one.name)));
  const notes = releaseNotes(changes, repository, summaryOf(promotion.body));
  const release = await github<{ html_url: string }>(`repos/${repository}/releases`, {
    method: "POST",
    body: JSON.stringify({
      tag_name: tag,
      target_commitish: promotion.merge_commit_sha,
      name: tag,
      body: `${notes}\n\nPromotion: #${promotion.number}`,
    }),
  });
  console.log(`Released ${tag}: ${release.html_url}`);
  // The jobs that publish the release read it (release.yml).
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\n`);
}

if (import.meta.main) {
  await main();
}
