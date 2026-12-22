---
description: Fix a GitHub issue with the fixer agent, have it reviewed, then auto-merge when CI is green.
argument-hint: <issue number>
---
<!-- Generated from the owner's second brain by its scripts/sync-agents.mjs. Do not edit here:
edit the second brain, then sync again. -->

`<second-brain>` is the owner's second brain: `G:\Projets\second-brain` on the owner's PC; in a
cloud session, the `second-brain` repository cloned beside this one. If it is not there, say so
in your report and go on with the repository's own rules.

You orchestrate the fix of issue #$ARGUMENTS.

1. Read the project profile `<second-brain>/projects/<repo>/agents-config.md` (`<repo>` = repo root folder name).
2. Read the issue (`gh issue view <n>`). **UI mockup** (`<second-brain>/resources/dev/maquettes-ui.md`). A minor UI change needs none. For a heavy design (a new screen, a journey across several screens, or the redesign of a whole screen), run the `designer` agent first. For any other UI change, the agent that codes makes the mockup and stops. Either way, show the mockup itself to the owner (not just a description) and wait for explicit approval; no reply is not approval. For each requested change, run the agent that made it again, with the mockup's path and the change, and show the new version. Then run the agent that codes with the path of the approved mockup and of its PNG, the approval date, the reason the owner gave and the variant not kept, if any: they go on the PR.
   Then run the `fixer` agent on the issue. If it stops on a technical decision, run the `architect` agent with the issue and the `fixer`'s whole report: it writes the ADR and takes over the fix, up to the PR. If the `architect` stops on a major-impact decision, show the owner the image of its diagram, never the Mermaid code (`<second-brain>/resources/dev/schemas-decisions.md`: attached to the message in a Claude project, opened on screen from a terminal), with the option chosen and the alternative, and wait for explicit approval; no reply is not approval. Then run it again with the path of the diagram, his answer and its date. If it stops on a UI mockup, or because the `designer` is needed, follow the **UI mockup** part above. Keep the PR number.
3. Run the `reviewer` on the PR, on Sonnet (its default). Run it on Opus (`model: opus` override) only if the PR changes a migration or the data model, an ADR, or the API contract. If it blocks on a missing ADR, run the `architect` on the PR's branch to write it (handle a stop as in step 2). For the other changes it requests, ask the `fixer` to address them on the same branch (tell it which UI mockup is already approved; if it stops on a new one or on a technical decision, handle it as in step 2, with the PR number), then run the `reviewer` again. Stop after 3 rounds and ask the owner. If the reviewer asks whether something is a technical decision, settle it before the merge: answer on the PR why it is not one, or run the `architect`.
4. If the change touches what a project-specific QA agent covers (see the profile), run it before the final review.
5. Once approved, merge per **profile: feature merge**. Default, auto-merge when CI is green:
   - `gh pr merge <n> --auto --rebase` (or the method in the profile);
   - if auto-merge is not enabled on the repo, wait for checks with a single `gh pr checks <n> --watch`, then `gh pr merge <n> --rebase` if all are green;
   - a commit pushed after the approval (a conflict settled, a CI fix, a merge of the base branch) needs the `reviewer` again on the new commits: an approval only counts for the commit it was given on;
   - never merge with a failing or pending required check, and never into a long-lived branch other than the integration branch;
   - **Wait for CI once.** Never poll it in a loop (no repeated `gh pr checks`, no `sleep`): when you need the result, run a single `gh pr checks <n> --watch`; in a cloud session, subscribe to the PR's activity and end the turn instead.
   **Test report**: once CI has finished (the same single wait), write or update the one test report comment of the PR as `<second-brain>/resources/dev/visuels-pr.md` says: figures read from the CI logs, no test run again, and the images the agents returned if the UI changes. Do it even if the PR is already merged.
6. When the PR is merged, close the issue (`gh issue close <n> --reason completed`) unless **profile: issue closing** says a workflow does it.
7. Run `/end-session` once the PR is merged, or before you stop if it is not: journal and roadmap of the second brain.
8. Report to the owner in French, in 3 lines max: root cause, PR, merge status.
