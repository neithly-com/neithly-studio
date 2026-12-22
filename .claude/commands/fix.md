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
2. **UI mockup.** If the request changes what the user sees and is not minor (`<second-brain>/resources/dev/maquettes-ui.md`), run the `designer` agent first. Show the mockup itself to the owner (not just a description) and wait for explicit approval; no reply is not approval. For each change he asks for, run the `designer` again and show the new version. Then give the approved mockup to the agent that codes, and say that it is approved.
   Then run the `fixer` agent on the issue. If it stops on a major-impact decision, relay the question to the owner and wait. If it stops because a UI mockup is needed, do the **UI mockup** part above, then run it again. Keep the PR number.
3. Run the `reviewer` on the PR, on Sonnet (its default). Run it on Opus (`model: opus` override) only if the PR changes a migration or the data model, an ADR, or the API contract. If it requests changes, ask the `fixer` to address them on the same branch (tell it which UI mockup is already approved; if it stops on a new one, handle it as in step 2), then run the `reviewer` again. Stop after 3 rounds and ask the owner.
4. If the change touches what a project-specific QA agent covers (see the profile), run it before the final review.
5. Once approved, merge per **profile: feature merge**. Default, auto-merge when CI is green:
   - `gh pr merge <n> --auto --rebase` (or the method in the profile);
   - if auto-merge is not enabled on the repo, wait for checks with a single `gh pr checks <n> --watch`, then `gh pr merge <n> --rebase` if all are green;
   - never merge with a failing or pending required check, and never into a long-lived branch other than the integration branch;
   - **Wait for CI once.** Never poll it in a loop (no repeated `gh pr checks`, no `sleep`): when you need the result, run a single `gh pr checks <n> --watch`; in a cloud session, subscribe to the PR's activity and end the turn instead.
6. When the PR is merged, close the issue (`gh issue close <n> --reason completed`) unless **profile: issue closing** says a workflow does it.
7. Report to the owner in French, in 3 lines max: root cause, PR, merge status.
