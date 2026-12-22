# 0064. A promotion to staging waits for the CI of dev

Date: 22 December 2026. Status: accepted, built (#1065); revised the same day, the CI of `dev` promotes by itself (#1194).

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

- **A workflow that promotes by itself when the CI ends** (done since, see the revision below). A push made with the token of a workflow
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

## Revision of 22 December 2026: the CI of `dev` promotes by itself

The command waited for the CI, but nothing started the command: `staging` stopped at 07:17 UTC and was
135 commits behind three hours and a half later. Each merge also started a whole CI on `dev`; the runs
piled up on the runners, and 13 were cancelled that morning.

Approved by the owner on 22 December 2026:

```mermaid
flowchart TB
  classDef removed fill:#fde2e1,stroke:#c0392b,color:#1f2328
  classDef added fill:#dcf5e3,stroke:#1a7f37,color:#1f2328
  classDef same fill:#f3f4f6,stroke:#8c959f,color:#1f2328

  subgraph before["BEFORE"]
    direction LR
    b1["Pull requests reach dev"]:::same --> b2["Whole tests for each one, in a queue"]:::removed
    b2 --> b3["Someone has to think of the promotion"]:::removed
    b3 --> b4["staging falls behind"]:::removed
  end

  subgraph after["AFTER"]
    direction LR
    a1["Pull requests reach dev"]:::same --> a2["Tests of the run in progress, then of the newest version only"]:::added
    a2 --> a3{"Tests green?"}:::same
    a3 -->|yes| a4["GitHub promotes by itself and leaves the checklist"]:::added
    a4 --> a5["staging up to date, its image is built"]:::added
    a3 -->|no| a6["Stop: staging does not change"]:::same
  end

  before ~~~ after
  style before fill:#ffffff,stroke:#8c959f
  style after fill:#ffffff,stroke:#8c959f
```

- **One run at a time on `dev`**: the one in progress ends, and only the newest of those that wait is
  kept. The merges in between were tested in the queue, and the newest commit holds them.
- **A job `promote` ends a green run**: it runs the same command, on the commit of the run. The rules of
  `staging` are unchanged.
- **The job starts by name what a push to `staging` starts** (the CI, the image, the installers, the
  Roadmap project), because GitHub starts nothing for a push made with the token of a workflow, except what is
  asked for by name. So no token of its own is needed. A test fails if a workflow follows `staging` and is
  not in the list.
- **The CI is one of them** for the pull request of the release, which a push of the job does not start
  either: it is the only place where the e2e, the bootstrap and the image run on the code of several
  merges brought together. Its checks show on the commit, so on that pull request.
  Its runs wait for each other as those of `dev` do: replaced by each promotion, none would finish.
- `pnpm promote` by hand stays, for a promotion that failed in the CI.

Set aside: a workflow that follows the end of the CI (`workflow_run`), which GitHub starts only from the
default branch, `main`, many commits behind; a scheduled agent, which costs a session each time.

Consequences:

- `staging` follows `dev` by one run of the CI, two at most when merges follow each other.
- A red run holds several merges: the cause is to look for among them.
- The run of a merge replaced by a newer one shows as cancelled.
