/**
 * Signs the reviewer's verdict with the GitHub App of the agents (`.github/workflows/sign-review.yml`,
 * ADR 0073). The cloud sessions can only post with the account of the owner, so their verdict is a
 * comment that GitHub does not take for an approval. This copies the last verdict of an administrator
 * on the last commit of each open pull request to `dev` as a review of the App: an approval, or a
 * request for changes. It never decides anything itself.
 */
import { type Review, verdictOn, type Verdict } from "#scripts/review-gate";

/** The App that signs. Its reviews are read back, so that a verdict is signed once. */
export const SIGNER = "eunbi-the-ferret[bot]";

export type SignEvent = "APPROVE" | "REQUEST_CHANGES";

/**
 * What the App posts on a commit: the last verdict that one of the `admins` gave on it, unless the
 * App already gave the same one. `admins` never holds the App itself.
 */
export function signatureFor(
  commit: string,
  reviews: readonly Review[],
  admins: ReadonlySet<string>,
): SignEvent | undefined {
  const asked = verdictOn(commit, reviews, admins);
  if (asked === undefined) return undefined;
  const signed: Verdict | undefined = verdictOn(commit, reviews, new Set([SIGNER]));
  if (signed === asked) return undefined;
  return asked === "approved" ? "APPROVE" : "REQUEST_CHANGES";
}

/** The text of the App's review: it says whose verdict it signs, in the words the gate reads. */
export function bodyFor(event: SignEvent, source: string) {
  const verdict = event === "APPROVE" ? "Approved by reviewer" : "Blocked by reviewer";
  return `${verdict}: signed for the review ${source}.`;
}

type PullRequest = {
  number: number;
  head: { sha: string; repo: { full_name: string } | null };
};

type FullReview = Review & { html_url: string };

async function github<T>(token: string, path: string, init: RequestInit = {}) {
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

async function all<T>(token: string, path: string) {
  const found: T[] = [];
  for (let page = 1; ; page++) {
    const next = await github<T[]>(
      token,
      `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
    );
    found.push(...next);
    if (next.length < 100) return found;
  }
}

/** The administrators among the authors: only they can ask for a signature. */
async function adminsAmong(token: string, repository: string, logins: ReadonlySet<string>) {
  const admins = new Set<string>();
  for (const login of logins) {
    if (login.endsWith("[bot]")) continue;
    const { permission } = await github<{ permission: string }>(
      token,
      `repos/${repository}/collaborators/${login}/permission`,
    );
    if (permission === "admin") admins.add(login);
  }
  return admins;
}

async function sign(read: string, write: string, repository: string, pull: PullRequest) {
  // A fork gets no signature: its branch is not the owner's.
  if (pull.head.repo?.full_name !== repository) return;
  const commit = pull.head.sha;
  const reviews = await all<FullReview>(read, `repos/${repository}/pulls/${pull.number}/reviews`);
  const authors = new Set(
    reviews.filter((review) => review.commit_id === commit).flatMap((r) => r.user?.login ?? []),
  );
  const admins = await adminsAmong(read, repository, authors);
  const event = signatureFor(commit, reviews, admins);
  if (!event) return;
  const source = reviews.findLast(
    (review) => review.commit_id === commit && admins.has(review.user?.login ?? ""),
  );
  await github(write, `repos/${repository}/pulls/${pull.number}/reviews`, {
    method: "POST",
    body: JSON.stringify({
      commit_id: commit,
      event,
      body: bodyFor(event, source?.html_url ?? `#${pull.number}`),
    }),
  });
  console.log(`#${pull.number} ${commit}: ${event}`);
}

async function main() {
  const repository = process.env.GITHUB_REPOSITORY!;
  // The token of the workflow reads; only the App's posts, and only reviews.
  const read = process.env.GITHUB_TOKEN!;
  const write = process.env.SIGNER_TOKEN!;
  // Every open pull request, whatever run woke this one: a missed event is made up.
  for (const pull of await all<PullRequest>(
    read,
    `repos/${repository}/pulls?state=open&base=dev`,
  )) {
    try {
      await sign(read, write, repository, pull);
    } catch (error) {
      console.error(`#${pull.number}: ${String(error)}`);
      process.exitCode = 1;
    }
  }
}

if (import.meta.main) {
  await main();
}
