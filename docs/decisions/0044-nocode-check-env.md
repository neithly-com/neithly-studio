# 0044. `nocode check --env`: what a deployment would break

Date: 20 December 2026. Status: accepted (#560). Follows ADR 0019 (the CLI is `nocode`, with
`check --env` optional), ADR 0022 (versions, "blocked: version missing") and ADR 0043 (the
variables an environment lacks).

## Context

ADR 0019 promised `nocode check --env <environment>`: before a deployment, compare the code to
deploy with what runs. The pieces now exist in the admin API: the unfinished runs of each version
(revision 14), the status `blocked` (revision 13) and the missing variables (revision 21). Nothing
puts them in front of someone who deploys by hand to Staging or Production, from a terminal or a CI.

## Decision

- **A real command**, `nocode check --env <environment>`, in `packages/cli`. It reads the working
  tree and the admin API of the environment, and writes nothing: no file, no run, no request other
  than a GET. `pnpm nocode check --env staging` builds it (Rspack, one file, `dist/nocode.js`) and
  runs it. `nocode check` with no `--env`, the validation of the code of ADR 0019, is not built:
  the command says so.
- **`nocode.json` at the root says where each environment runs**: the address of each application
  of `apps/`. No key in it: the admin key of an environment is read from `NOCODE_KEY_<NAME>`
  (`NOCODE_KEY_STAGING`), as the file is committed and the key must not be. The key goes to the
  addresses of the file and nowhere else, and no redirect is followed.
- **It says two things.**
  - **Variables**, per application: those its `.env.example` expects (ADR 0043) that the environment
    has no value for, by name. The same reading as the console, from `@repo/environment-reader`.
  - **Versions**, once per environment, as its applications share their database: for each
    version of a workflow that has unfinished runs and whose code is not in the files of `apps/`,
    how many runs a deployment would leave "blocked, version missing". An old version kept beside
    the new one (`ship-order.v1.workflow.ts`) counts as code. The runs already blocked are said, and
    do not fail the check: the code to deploy may be what brings them back.
- **Exit code**: 0 nothing breaks, 1 a deployment would break something (variables missing, runs
  without code), 2 something could not be checked (an application that does not answer, or too old
  to say) or the command was misused. An unread application is never "nothing missing". `--json`
  gives the same, for a CI.
- **Names and counts only**, never a value: not of a variable, not of a run.

## Consequences

- The command reads the files of the working tree, not a branch: a CI checks the commit it has
  checked out.
- It reads the first application that answers for the versions. An environment where none answers
  exits 2.
- The package is bundled because Node alone cannot run the workspace: its packages import each
  other without an extension, and use syntax that Node does not strip. The bundle has no
  dependency to install.
- The command is part of this repository for now. How a generated project gets it (`nocode upgrade`,
  ADR 0019) is not decided.
- Rejected: asking the tool (its API, with a session) instead of the environment. It would need an
  account and a token in a CI, and the tool does not know a hand-made deployment better than the
  environment itself. Rejected too: failing on the runs already blocked, which a deployment of the
  right code repairs.
