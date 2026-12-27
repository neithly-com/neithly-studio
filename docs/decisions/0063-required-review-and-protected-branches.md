# 0063. Required review and protected branches

Date: 22 December 2026. Status: accepted, built in part (the status `reviewer-approval` is built; the rules of the repository are imported by hand by the owner, once this is in `dev` for that of `dev`).

## Context

`dev` required only the check `gate`. That a pull request is reviewed before its merge was a written
rule, and nothing held it: #878, #963, #967 and #1035 were merged without a review, and 23 pull
requests received commits after their last one. `main` and `staging` had no rule at all: a direct push,
a forced push or a deletion went through, and "Automatically delete head branches" could have removed
`staging` when its promotion to `main` was merged.

The required review of GitHub does not fit. The agents open and review the pull requests with the
account of the owner, and GitHub refuses that an author approves their own pull request. Only the
reviews made on the owner's machine can come from another account, `eunbi-the-ferret[bot]`.

## Decision

1. **A status says the verdict.** `.github/workflows/review.yml` writes the commit status
   `reviewer-approval` (`scripts/review-gate.ts`), and the rules of `dev` require it beside `gate`. They
   accept it only from GitHub Actions, so a status set with a personal token does not count.
2. **What approves.** An approval of GitHub, or a review whose text starts with `Approved by reviewer`.
   `Blocked by reviewer`, or a request for changes, refuses. Any other comment decides nothing. The last
   verdict wins.
3. **On the last commit only.** A verdict holds for the commit it was given on. A commit pushed later has
   no status, which blocks, until the reviewer passes again.
4. **From whom.** The repository is public and anyone may post a review: only those who can push to it
   count, and `eunbi-the-ferret[bot]`.
5. **In the merge queue too.** GitHub requires the status on the commit the queue tests, so the workflow
   reads the verdict of the pull request again and writes it there. A refusal given while the pull
   request is in the queue is written there too. Each push to `dev` also reads every
   open pull request, which makes up for a missed event and for the forks, whose own token cannot write.
6. **The promotions are not concerned.** They do not target `dev`: they gather reviewed pull requests.
7. **`staging`** refuses a forced push and its deletion. It still moves by a direct push, since a
   promotion is a fast-forward made without a pull request.
8. **`main`** refuses the same, and any direct push: only a pull request changes it, merged with a merge
   commit. A squash or a rebase would rewrite the commits of `staging`, and the next promotion would
   show them all again. No approval is asked of GitHub there, for the reason said above.
9. **No one bypasses these rules**, the administrators included: the agents work with an administrator's
   account, and an exception for it would be one for them. In an emergency the owner disables the rule
   in Settings > Rules, which leaves a trace.

## Rejected

- **A job in `ci.yml`.** The CI starts at a push, before the review: the job would have to be run again
  after each one. A run per review would also leave several checks of one name on a commit.
- **One required approval of GitHub**, by `eunbi-the-ferret[bot]`. The cloud sessions cannot post as the bot. This
  is the better guard, and replaces the text of the comment the day they can.
  (22 December 2026: ADR 0073 has the App sign the verdicts of the cloud sessions, which lifts this
  reason.)
- **A verdict that survives a merge of `dev`.** Telling a harmless merge from one that settles conflicts
  needs a diff of its own. The second pass of the reviewer reads only the new commits.

## Consequences

- A pull request reviewed, then changed, waits for a second pass. That is the point.
- A verdict written by an agent that did not review still passes: they share one account. The status
  proves that a verdict was given on this commit, not who gave it.
- `main` no longer receives fast-forwards: it has a merge commit per promotion that `staging` does not.
- The workflow runs the script of `dev`, so a pull request that changes the script does not judge itself
  with it. The workflow file still comes from the pull request, as GitHub does for these events: a
  change of `review.yml` deserves a careful review.
- An approved pull request from a fork waits for the next push to `dev` to get its status. Running the
  last `Review` run of `dev` again gives it at once.
  If it is refused while it is in the queue, it must be taken out by hand: its run cannot write there.
- The workflows share one quota of the API, 5,000 requests an hour. Out of it, the run waits for its
  return, up to an hour, and writes nothing meanwhile, nor from what it read before the wait: the pull request stays blocked, then gets its
  verdict without anyone running the job again (27 December 2026). The status of the Roadmap
  project (`scripts/project-status.ts`) used most of it, one request per epic and feature at each run: it now
  reads the sub-issues with the items of the project.
- The rules live in the settings of GitHub, not in the repository: changing them leaves no commit.
- The changelog of a release reaches `dev` through a pull request
  ([ADR 0065](0065-changelog-by-pull-request.md)), which needs an approval as any other.
