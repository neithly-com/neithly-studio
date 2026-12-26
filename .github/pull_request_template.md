<!-- Fill each section in, as AGENTS.md says. Remove a line that does not apply. -->

Closes #
Part of #

## Why

<!-- The task or the problem. -->

## The request, point by point

<!-- Each point of the request as it was made (issue, feedback, screenshots): done or not done,
and why, with a screenshot of the running app for each screen. -->

## UI mockup

<!-- "UI mockup approved by the owner on <date>.", its image, what it shows, why this one if a
reason was given, the variant not kept. For a minor change: "Minor UI change, no mockup" and what
changes. For one like those already there: "Follows an approved pattern, no mockup", the pattern and
a screenshot. Remove the section if nothing changes on screen. -->

## Decision diagram

<!-- For a major technical decision: "Decision diagram approved by the owner on <date> (ADR <n>).",
then the diagram as a Mermaid block. Remove the section otherwise. -->

## What changed

<!-- By workspace: `apps/web`, `apps/api`, `packages/...`. -->

## Reused, and new

<!-- What existing components, hooks and functions this uses. For anything new that looks like
something already there: why it was needed. -->

## Decided alone, and unsure

<!-- Names, structure, wording you chose; what you are not sure of. -->

## Contract changes

<!-- One line each, or "None": data model (tables, migrations), API contract (routes, schemas,
operationIds), dependencies, environment variables, features. -->

## Tests

<!-- Tests added or changed, and the use cases of docs/test-plan/ they cover. -->

## Written down with the code

<!-- What this pull request updates beside the code, or "None" for each. -->

- Decisions (`docs/decisions`):
- Guides (`docs/user`, `docs/dev`):
- Test plan (`docs/test-plan/`):

## Checks

- [ ] `pnpm check`
- [ ] `pnpm turbo run e2e` (API contract, routing or app shell)
- [ ] `pnpm --filter @repo/generator check-project` (`packages/generator`; the CI runs it too)

<!-- How to try the change by hand. -->
