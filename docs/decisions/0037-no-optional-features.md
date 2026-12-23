# 0037. No optional features in the repository

Date: 20 December 2026. Status: accepted and done on 20 December 2026 (#619). Replaces ADR 0012,
"Optional features", removed with the system it described.

## Context

ADR 0012 let a repository made from the template add or remove pieces (`queue`, `workflow`…) with
`pnpm features`, `feature:<name>` markers in shared files, and `template.json`. This repository is
the platform itself: it keeps the queue and the workflow engine for good, and the markers only made
the files that held them harder to read and to change.

## Decision

- **Removed**: `pnpm features` and `scripts/features`, `template.json`, the markers, ADR 0012, and
  the choice of features in `pnpm bootstrap`.
- **The queue and the workflow engine stay**, as ordinary code.
- **What a user's project holds is the generator's business** (`packages/generator`, ADR 0025): a
  project gets an application or a package on demand, not through the features of the template.

## Consequences

- The CI checks one build, no longer each feature alone and all of them.
- The extensions (ADR 0036) are how the tool is extended; the features are not one of their types.
