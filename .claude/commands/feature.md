---
description: Build a feature end to end with the shared agents (mockup → diagram → architect → tests → docs → QA → review → auto-merge).
argument-hint: <feature description or issue number>
---
<!-- Generated from the owner's second brain by its scripts/sync-agents.mjs. Do not edit here:
edit the second brain, then sync again. -->

`<second-brain>` is the owner's second brain: `G:\Projets\second-brain` on the owner's PC; in a
cloud session, the `second-brain` repository cloned beside this one. If it is not there, say so
in your report and go on with the repository's own rules.

You orchestrate the agent chain for: $ARGUMENTS

1. Read the repo's `AGENTS.md` (or `CLAUDE.md`) and the project profile `<second-brain>/projects/<repo>/agents-config.md` (`<repo>` = repo root folder name). Use **Agent chain** from the profile; default chain: designer (heavy UI design only) → architect → test-plan → doc-writer → reviewer.
2. If the argument is an issue number, read it (`gh issue view`) and pass it to the architect. One run is one PR: a task, or a small feature that fits in one PR. For a larger feature, split it into tasks (sub-issues, or a list in the feature while the owner freezes issue creation) first and take one of them; never take an epic.
3. **UI mockup** (`<second-brain>/resources/dev/maquettes-ui.md`). A minor change, or one that follows an approved pattern, needs none. For a heavy design, run the `designer` agent first; otherwise the agent that codes makes the mockup and stops. Show the mockup itself to the owner and wait for explicit approval; no reply is not approval. For each requested change, run the agent that made it again, with the mockup's path and the change. Then run the agent that codes with the path of the approved mockup and of its PNG, the approval date, the reason the owner gave and the variant not kept, if any.
   Then run the `architect` agent. If it stops on a major decision, show the owner the image of its diagram, never the Mermaid code (`<second-brain>/resources/dev/schemas-decisions.md`), with the option chosen and the alternative, and wait for explicit approval. Then run it again with the path of the diagram, his answer and its date. If it stops on a UI mockup, or because the `designer` is needed, follow the **UI mockup** part above. Keep the PR number it returns.
4. Run the next agents of the chain one at a time on that PR's branch, giving each the PR number and what the previous agents reported (e.g. `e2e` if a journey changed, `test-plan`, `doc-writer`, project-specific QA agents when their condition in the profile is met).
5. If an agent opens issues for defects in this PR, run the `fixer` on each, then come back to the chain. Tell it which UI mockup is already approved; if it stops on a new one, handle it as in step 3. If it stops on a technical decision, run the `architect` with the issue and its report: it writes the ADR and takes over the fix (handle a stop as in step 3).
6. Run the `reviewer`, on Sonnet (its default). Run it on Opus (`model: opus` override) only if the PR changes a migration or the data model, an ADR, or the API contract. If it blocks on a missing ADR, run the `architect` on the PR's branch to write it (handle a stop as in step 3). For the other changes it requests, fix them yourself on the branch (or with the agent that owns the area; a UI change beyond the approved mockup, unless the note exempts it, needs a new mockup and approval first), push, and run the `reviewer` again. Stop after 3 review rounds and ask the owner. If the reviewer asks whether something is a technical decision, settle it before the merge: answer on the PR why it is not one, or run the `architect`.
7. Once the reviewer approves: merge per **profile: feature merge** (default: auto-merge when CI is green — see `/fix` step 5 for the commands). A commit pushed after the approval needs the `reviewer` again on the new commits: an approval only counts for the commit it was given on. Merge the integration branch into the PR only to settle a conflict: a merge queue tests with it anyway, and each merge costs a CI run and a review. **Wait for CI once.** Never poll it in a loop (no repeated `gh pr checks`, no `sleep`): when you need the result, run a single `gh pr checks <n> --watch`; in a cloud session, subscribe to the PR's activity and end the turn instead.
   **Test report**: only if the UI changes. Once CI has finished (the same single wait), write or update the report comment as `<second-brain>/resources/dev/visuels-pr.md` says, even if the PR is already merged.
8. When the PR is merged into the integration branch, close its task issue (`gh issue close <n> --reason completed`) unless **profile: issue closing** says a workflow does it.
9. Run `/end-session` once the PR is merged, or before you stop if it is not: journal and roadmap of the second brain.
10. Report to the owner in French, in 5 lines max: PR, ADR, tests, docs, merge status, issues opened.
