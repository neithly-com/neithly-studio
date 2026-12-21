---
description: Build a feature end to end with the shared agents (architect → tests → docs → QA → review → auto-merge).
argument-hint: <feature description or issue number>
---
<!-- Generated from the owner's second brain by its scripts/sync-agents.mjs. Do not edit here:
edit the second brain, then sync again. -->

`<second-brain>` is the owner's second brain: `G:\Projets\second-brain` on the owner's PC; in a
cloud session, the `second-brain` repository cloned beside this one. If it is not there, say so
in your report and go on with the repository's own rules.

You orchestrate the agent chain for: $ARGUMENTS

1. Read the repo's `AGENTS.md` (or `CLAUDE.md`) and the project profile `<second-brain>/projects/<repo>/agents-config.md` (`<repo>` = repo root folder name). Use **Agent chain** from the profile; default chain: architect → test-plan → doc-writer → reviewer.
2. If the argument is an issue number, read it (`gh issue view`) and pass it to the architect.
3. Run the `architect` agent. If it stops on a major-impact decision, relay the question to the owner and wait. Keep the PR number it returns.
4. Run the next agents of the chain one at a time on that PR's branch, giving each the PR number and what the previous agents reported (e.g. `e2e` if a journey changed, `test-plan`, `doc-writer`, project-specific QA agents when their condition in the profile is met).
5. If an agent opens issues for defects in this PR, run the `fixer` on each, then come back to the chain.
6. Run the `reviewer`. If it requests changes, fix them yourself on the branch (or with the agent that owns the area), push, and run the `reviewer` again. Stop after 3 review rounds and ask the owner.
7. Once the reviewer approves: merge per **profile: feature merge** (default: auto-merge when CI is green — see `/fix` step 5 for the commands).
8. When the PR is merged into the integration branch, close its task issue (`gh issue close <n> --reason completed`) unless **profile: issue closing** says a workflow does it.
9. Report to the owner in French, in 5 lines max: PR, ADR, tests, docs, merge status, issues opened.
