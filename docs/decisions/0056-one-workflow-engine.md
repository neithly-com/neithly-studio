# 0056. One workflow engine: the platform drops its own

Date: 20 December 2026. Status: accepted (#552, backlog EN-5). Replaces the part of ADR 0016 that
put the engine in the platform.

## Context

Two copies of the engine existed. `packages/workflow` came with the template: the platform API ran it
(`apps/api/src/workflows`) with no workflow declared, and its six tables lived in the schema `wf` of
the platform database. The base of the generator (`packages/generator/base/packages/workflow`) was
copied from it on 14 November (ADR 0019 and the phases of the design), then evolved alone: the admin
API, the processes (`wf.instances`), the versions, one run at a time (ADR 0031), the robustness
tests. The platform copy had not changed since, so the two had drifted: ADR 0031 said so.

## Decision

The platform keeps a single engine: the one every generated project holds, in
`packages/generator/base/packages/workflow`.

- `packages/workflow` and `apps/api/src/workflows` are removed, with the start of the engine in
  `main.ts`, the dependency of `@repo/api` and `@repo/db` on it, and its tables in the schema of
  `@repo/db`.
- One migration drops the schema `wf` of the platform database (`remove_workflow_engine`, written by
  drizzle-kit, not by hand). The platform declared no workflow: its tables hold no run to keep. The
  engine of a project keeps its own tables, in the database of that project.
- The tests of the engine run where the engine lives: in a generated project (`check-project`, ADR
  0019), which the CI already runs for a change of `packages/generator`. The test plan points to the
  copies in the base.

## Consequences

- The platform no longer starts an engine: its start is faster, and Valkey serves only its queue
  (`@repo/queue`) and its health.
- A bug in the engine is fixed once, in the base, and reaches the projects by the update of the
  code of the tool (ADR 0030).
- A change of the base is no longer checked by a `@repo/workflow` test job in the CI of the platform;
  the checks of the generator (`check-project`) are the safety net, as for the rest of the base.

## Set aside

- **Keeping the platform copy for its own use:** it has none, and a second copy drifts again.
- **Sharing one package between the platform and the base:** the base is copied into projects that
  live without the platform (ADR 0019).
