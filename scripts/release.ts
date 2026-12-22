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
    const link = pullRequest === undefined ? "" : ` (#${pullRequest})`;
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

  const commits = await github<{ sha: string; commit: { message: string } }[]>(
    `repos/${repository}/pulls/${promotion.number}/commits?per_page=250`,
  );
  const changes: Change[] = [];
  for (const { sha, commit } of commits) {
    const pulls = await github<{ number: number; base: { ref: string } }[]>(
      `repos/${repository}/commits/${sha}/pulls`,
    );
    const pullRequest = pulls.find((pull) => pull.base.ref === "dev")?.number;
    changes.push({ message: commit.message, ...(pullRequest ? { pullRequest } : {}) });
  }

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
