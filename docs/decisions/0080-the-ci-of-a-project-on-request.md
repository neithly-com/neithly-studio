# The CI of a project is added on request, for the host of its repository

- Date: 2026-12-22
- Status: accepted, built

## Context

Every generated project held `.github/workflows/ci.yml`. It did nothing on another host, and GitHub
refuses a push of it from a token without the "Workflows" right, which made linking fail with a
token that could only write the code.

## Decision

A project gets no CI. With the address of a GitHub or GitLab repository, a box, unticked, adds the
CI of that host: at the creation, or in the commit that linking pushes.

- The generator has two more pieces, `github` and `gitlab`, each one file, in no project unless
  asked for. A project that has the file has the piece: updates of the tool keep it up to date, and
  never add one to a project without it.
- `ci` is an optional field of the remote in the API. The executor makes the commit and pushes it
  under one lock, and takes it back if the push is refused.
- A link pushes every branch or none, so a refusal leaves the remote empty for the next try.

```mermaid
flowchart LR
  A[Address of an empty remote] --> H{Host}
  H -->|GitHub or GitLab| B{Box ticked?}
  H -->|another| C[Push the code alone]
  B -->|no| C
  B -->|yes| D[Commit the CI of the host] --> P{Push accepted?}
  P -->|yes| L[Linked]
  P -->|no| R[Commit taken back, reason said]
```

## Rejected

- A box for GitHub only: GitLab users would have none.
- Keeping the file in every project: it assumes GitHub.

## Consequences

- Projects made before keep their file, and a push of it still needs "Workflows".
- Linked later, the commit is on the main branch only.
- The GitLab file starts Docker in its job, which needs a privileged runner. It has not run on
  GitLab yet.
