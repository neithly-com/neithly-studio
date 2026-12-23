/**
 * Says on a pull request to `dev` whether its last commit is approved, as the commit status
 * `reviewer-approval` (`.github/workflows/review.yml`), which the rules of `dev` require (ADR 0063).
 *
 * GitHub's own required review cannot be used: the agents open and review pull requests with the
 * account of the owner, and GitHub refuses that an author approves their own pull request. So a
 * verdict is an approval of GitHub or a review whose text starts with `Approved by reviewer`, and
 * it holds for the commit it was given on: a commit pushed afterwards has no status, and waits.
 */
import { readFileSync } from "node:fs";

/** The name of the status. No job may have it: the rules would take its check for the status. */
export const CONTEXT = "reviewer-approval";

/** The App that posts the reviews from the owner's machine: no collaborator, but trusted. */
const REVIEW_BOT = "eunbi-the-ferret[bot]";

export type Review = {
  user: { login: string } | null;
  body: string | null;
  state: string;
  /** Null once the commit is gone from GitHub. */
  commit_id: string | null;
};

export type Verdict = "approved" | "blocked";

/** What one review decides. A plain comment, or the answers to a thread, decide nothing. */
export function verdictOf({ state, body }: Pick<Review, "state" | "body">): Verdict | undefined {
  if (state === "DISMISSED" || state === "PENDING") return undefined;
  if (state === "APPROVED") return "approved";
  if (state === "CHANGES_REQUESTED") return "blocked";
  const text = (body ?? "").trimStart();
  if (/^approved by reviewer\b/i.test(text)) return "approved";
  if (/^blocked by reviewer\b/i.test(text)) return "blocked";
  return undefined;
}

/**
 * The verdict on a commit: the last one given on it, the reviews being in the order of GitHub, the
 * oldest first. The repository is public, and anyone may review: only `trusted` people count.
 */
export function verdictOn(
  commit: string,
  reviews: readonly Review[],
  trusted: ReadonlySet<string>,
) {
  return reviews
    .filter((review) => review.commit_id === commit && trusted.has(review.user?.login ?? ""))
    .map(verdictOf)
    .findLast((verdict) => verdict !== undefined);
}

/** The pull request of a branch of the merge queue: `gh-readonly-queue/dev/pr-<number>-<base>`. */
export function pullRequestOfQueue(ref: string) {
  const found = /^(?:refs\/heads\/)?gh-readonly-queue\/dev\/pr-(\d+)-[0-9a-f]+$/.exec(ref);
  return found ? Number(found[1]) : undefined;
}

type Status = { state: "success" | "failure"; description: string };

/**
 * The status to write, or none when the one there already says it. A commit nobody reviewed is left
 * without a status, which blocks as well: a red cross would say that something is wrong. In the
 * queue (`answer`) a refusal is written, or the entry would wait for the status until it times out.
 */
export function statusToWrite(
  verdict: Verdict | undefined,
  current: string | undefined,
  answer = false,
): Status | undefined {
  if (verdict === "approved") {
    return current === "success"
      ? undefined
      : { state: "success", description: "The last commit is approved" };
  }
  if (current === "failure" || (verdict === undefined && current === undefined && !answer)) {
    return undefined;
  }
  return {
    state: "failure",
    description:
      verdict === "blocked" ? "The reviewer asks for changes" : "The last commit is not approved",
  };
}

type PullRequest = { number: number; head: { sha: string }; base: { ref: string } };

async function github<T>(path: string, init: RequestInit = {}) {
  const response = await fetch(`https://api.github.com/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "content-type": "application/json",
    },
  });
  if (!response.ok) throw new Error(`GitHub ${path}: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

async function all<T>(path: string) {
  const found: T[] = [];
  for (let page = 1; ; page++) {
    const next = await github<T[]>(
      `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
    );
    found.push(...next);
    if (next.length < 100) return found;
  }
}

/** Those who can push to the repository. A login GitHub does not know is trusted with nothing. */
async function trustedAmong(repository: string, logins: ReadonlySet<string>) {
  const trusted = new Set<string>();
  for (const login of logins) {
    if (login === REVIEW_BOT) trusted.add(login);
    else if (!login.endsWith("[bot]")) {
      const { permission } = await github<{ permission: string }>(
        `repos/${repository}/collaborators/${login}/permission`,
      );
      if (permission === "admin" || permission === "write") trusted.add(login);
    }
  }
  return trusted;
}

/**
 * Writes the status of a pull request on its last commit, or on the one the queue tests. It reads
 * again after it writes, until nothing is left to write: a review posted meanwhile has a run of its
 * own, whose status this one may have replaced with an older verdict.
 */
async function report(repository: string, pull: PullRequest, queued?: string) {
  const commit = queued ?? pull.head.sha;
  for (let attempt = 0; attempt < 5; attempt++) {
    const reviews = (await all<Review>(`repos/${repository}/pulls/${pull.number}/reviews`)).filter(
      (review) => review.commit_id === pull.head.sha && verdictOf(review) !== undefined,
    );
    const authors = new Set(reviews.flatMap((review) => review.user?.login ?? []));
    const verdict = verdictOn(pull.head.sha, reviews, await trustedAmong(repository, authors));

    const { statuses } = await github<{ statuses: { context: string; state: string }[] }>(
      `repos/${repository}/commits/${commit}/status?per_page=100`,
    );
    const current = statuses.find((status) => status.context === CONTEXT)?.state;
    const status = statusToWrite(verdict, current, queued !== undefined);
    console.log(
      `#${pull.number} ${commit}: ${verdict ?? "no verdict"}, ${status?.state ?? "kept"}`,
    );
    if (!status) return;
    await github(`repos/${repository}/statuses/${commit}`, {
      method: "POST",
      body: JSON.stringify({ ...status, context: CONTEXT }),
    });
  }
  throw new Error(`The status of ${commit} does not settle`);
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY!;
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8")) as {
    pull_request?: { number: number };
    merge_group?: { head_ref: string; head_sha: string };
  };
  const read = (number: number) => github<PullRequest>(`repos/${repository}/pulls/${number}`);

  if (event.merge_group) {
    const { head_ref, head_sha } = event.merge_group;
    const number = pullRequestOfQueue(head_ref);
    if (number === undefined) throw new Error(`No pull request in the name of ${head_ref}`);
    await report(repository, await read(number), head_sha);
  } else if (event.pull_request) {
    // Read again: the event may be older than the last push.
    const pull = await read(event.pull_request.number);
    await report(repository, pull);
    // Already in the queue: a refusal must reach the commits that the queue tests.
    const branches = await github<{ object: { sha: string } }[]>(
      `repos/${repository}/git/matching-refs/heads/gh-readonly-queue/dev/pr-${pull.number}-`,
    );
    for (const { object } of branches) await report(repository, pull, object.sha);
  } else {
    // A push to dev: every open pull request, which makes up for a missed event.
    for (const pull of await all<PullRequest>(`repos/${repository}/pulls?state=open&base=dev`)) {
      try {
        await report(repository, pull);
      } catch (error) {
        // The others are still read; the run ends in error.
        console.error(`#${pull.number}: ${String(error)}`);
        process.exitCode = 1;
      }
    }
  }
}

if (import.meta.main) {
  await main();
}
