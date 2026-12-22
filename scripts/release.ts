/**
 * Makes a release when a promotion is merged into `main` (`.github/workflows/release.yml`): a
 * tag named by the date, notes made from the Conventional Commits the promotion brings, and a GitHub
 * Release with them. `scripts/release-changelog.ts` then brings the notes to `CHANGELOG.md`.
 */
import { appendFileSync, readFileSync } from "node:fs";

/** The sections of the notes, in their order. The other types concern no one who uses the tool. */
const SECTIONS = [
  ["feat", "Features"],
  ["fix", "Fixes"],
  ["perf", "Performance"],
  ["docs", "Documentation"],
] as const;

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

/** The notes of a release, in Markdown: a section per kind, a line per change, said once. */
export function releaseNotes(changes: readonly Change[]) {
  const lines = new Map<string, Set<string>>(SECTIONS.map(([type]) => [type, new Set()]));
  const breaking = new Set<string>();
  for (const { message, pullRequest } of changes) {
    const [header = "", ...body] = message.split(/\r?\n/);
    const parsed = HEADER.exec(header.trim());
    if (!parsed) continue;
    const { type, scope, subject } = parsed.groups!;
    const number = pullRequest === undefined ? "" : ` (#${pullRequest})`;
    // The subject of a squashed pull request ends with it already.
    const link = subject!.endsWith(number) ? "" : number;
    const line = `- ${scope ? `**${scope}**: ` : ""}${subject}${link}`;
    lines.get(type!)?.add(line);
    if (parsed.groups!.breaking || body.some((one) => one.startsWith("BREAKING CHANGE:"))) {
      breaking.add(line);
    }
  }
  const sections: string[] = [];
  if (breaking.size > 0) sections.push(`### Breaking changes\n\n${[...breaking].join("\n")}`);
  for (const [type, title] of SECTIONS) {
    const found = lines.get(type)!;
    if (found.size > 0) sections.push(`### ${title}\n\n${[...found].join("\n")}`);
  }
  return sections.length > 0 ? sections.join("\n\n") : "No change for the users of the tool.";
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
  const notes = releaseNotes(changes);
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
