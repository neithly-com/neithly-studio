# 0073. Reviews signed by the GitHub App of the agents

Date: 22 December 2026. Status: accepted, built (the environment `eunbi` and its key are set by hand by
the owner; the workflow acts once it reaches `main`).

## Context

The agents open and review the pull requests with the account of the owner. GitHub refuses that an
author approves their own pull request, so the reviewer agent writes its verdict as a comment that
starts with `Approved by reviewer`, which the status `reviewer-approval` reads (ADR 0063). A GitHub App
of the agents, `eunbi-the-ferret[bot]`, can approve, but only from the owner's machine, where its key
is: the cloud sessions send every call to GitHub with the owner's account. On 22 December 2026, one
pull request out of the last hundred had a review of the App.

## Decision

```mermaid
flowchart LR
  subgraph Before
    R1[Reviewer agent] --> C1["Comment: Approved by reviewer<br/>(owner's account)"] --> G1[reviewer-approval green]
  end
  subgraph After
    R2[Reviewer agent] --> C2["Verdict on the last commit<br/>(owner's account)"]
    C2 --> W["Sign review<br/>(file and key of main only)"]
    W --> A["Approve or Request changes<br/>(eunbi-the-ferret[bot])"]
    A --> G2["reviewer-approval green<br/>+ a GitHub approval"]
  end
```

1. **A workflow signs the verdict** (`.github/workflows/sign-review.yml`, `scripts/sign-review.ts`). At
   the end of each run of `Review`, it reads every open pull request to `dev` and posts, as the App,
   the last verdict an administrator of the repository gave on its last commit: an approval, or a
   request for changes. It never decides anything itself.
2. **Once per verdict.** The App's own review wakes `Review`, then this workflow again: it finds the
   verdict already signed and stops. A new verdict of the administrator is signed again.
   A verdict taken back after it was signed (edited into a plain comment, dismissed) gets a request
   for changes from the App, so that its approval does not keep the pull request green alone.
3. **Only an administrator asks for a signature.** The repository is public: a review of someone else,
   a pull request from a fork, or a verdict on a commit that is no longer the last one is ignored.
4. **The key lives in the environment `eunbi`**, which only `main` may use, as the secret
   `EUNBI_PRIVATE_KEY`; the ID of the App is its variable `EUNBI_APP_ID`. It is a key of its own,
   apart from the one on the owner's machine: each can be revoked alone.
5. **`workflow_run` runs the file and the scripts of the default branch**, so a pull request cannot
   change what signs it nor reach the key. The token the job makes lasts one hour, for this repository
   and for pull requests only.

## Rejected

- **The workflow on `pull_request_review`.** It would run the file of the pull request, which could
  then print the key.
- **No signature, the comment being enough.** `reviewer-approval` accepts it, but GitHub shows no
  approval, and its own required review cannot be turned on.
- **The review itself in GitHub Actions**, with a key of the Claude API. The App would then attest a
  real reading of the diff, but each pull request would cost calls to the API.
- **Workload federation (OIDC) instead of a key.** No secret to keep, but in preview when this was
  decided. To take up once it is stable.

## Consequences

- The signature proves no more than `reviewer-approval` did: that a verdict was written on this commit
  by the owner's account, not that a review took place (ADR 0063, Consequences).
- Each pull request to `dev` shows an approval of GitHub by another account than its author. The
  required review of GitHub can then replace the text of the comment, as ADR 0063 foresaw.
- Any later workflow of `main` that names the environment `eunbi` reaches the key: such a change
  deserves a careful review.
- Nothing is signed before the workflow reaches `main`, nor while the environment has no key: the job
  fails, and `reviewer-approval` goes on reading the comments as before.
