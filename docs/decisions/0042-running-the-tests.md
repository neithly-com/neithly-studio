# 0042. Running the tests of a project from the editor

Date: 20 December 2026. Status: accepted on 20 December 2026, the executor and the API built (#564);
the console follows in a task of its own. Completes ADR 0019 (the checks) and ADR 0020 (the executor).

## Context

The generator writes a test beside each workflow (#563), and a project writes its own. Until now
they run only in a terminal, or in the CI of the host: the editor, where the code is written, cannot
say whether they pass.

## Decision

- **The tests are a job of the executor**, as the checks are: the head of the branch in a folder of
  its own, `pnpm install`, then `TEST_ARGS` after `pnpm` (`turbo run test` by default). One job of a
  project at a time, in the background, its output kept like those of the other jobs.
- **The API starts it** with `POST /projects/:projectId/repository/tests` (the branch in the body),
  which answers 202 and the job, read as the others with `GET .../repository/jobs?kind=tests`.
- **They run on what is committed**, not on the drafts: a test that passes on a draft the commit
  does not hold would say nothing of the code that is kept.
- **Their database** is made for each run and removed after it, with a queue of its own (ADR 0072):
  the folder of the job holds no `.env`.

## Rejected

- A route per test file: the first need is to know whether the project holds, and `turbo` already
  runs what changed.
- The drafts over the head, as the checks can: tests are slower, and a result must name a commit.

## Consequences

The console shows the job with the checks, in a task that follows; its results are the output of the
`tests` step. Running a single file or reading the results by test is later work.
