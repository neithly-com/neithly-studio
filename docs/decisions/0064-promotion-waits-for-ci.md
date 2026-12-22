# 0064. A promotion to staging waits for the CI of dev

Date: 22 December 2026. Status: accepted, built (#1065).

## Context

A promotion to `staging` is automatic once its checklist is green (`docs/dev/releases.md`), and the
first point of the list is a green CI on the promoted commit. Nothing checked it: 14 of 15 promotions
in a row were pushed while the CI of `dev` was still running, one on a commit whose CI then failed.
The checklist was not kept either.

`gate`, the check that `dev` requires, does not tell the two apart: the merge queue leaves a green
`gate` on the merge commit, which is the very commit that `dev` then receives.

## Decision

- **One command promotes**: `pnpm promote` waits for the CI of `dev` on the commit, stops unless it
  is green, writes the checklist as a comment on the commit, and fast-forwards `staging`. When the
  generator changed, it also stops unless `check-project` passed in that CI, or was said to pass by
  hand.
- **The CI of `dev` posts a status, `dev-ci`**, on a commit once it is green there, and only there.
- **The rules of `staging` require `dev-ci`**, with no one allowed around them, so that a push by hand
  is held to the same.

The promotion stays automatic, and the one to `main` still waits for the owner.

## Set aside

- **A workflow that promotes by itself when the CI ends.** A push made with the token of a workflow
  starts no other workflow: the image of `staging`, the Roadmap project and the checks of the release
  pull request would no longer run. It would need a token of its own.
- **Requiring `gate` on `staging`**: green too early, as said above.
- **A pull request for each promotion**: it would run the whole CI again, and `staging` would get a
  merge commit that `dev` lacks.

## Consequences

- `staging` is at least as late as the CI of `dev`, about 20 minutes.
- An unstable test on `dev` now holds promotions back until its job is run again.
- When the merge queue pushes several merges at once, only the last commit gets a run of the CI: it
  is the one to promote.
