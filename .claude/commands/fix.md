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
2. Run the `fixer` agent on the issue. If it stops on a major-impact decision, relay the question to the owner and wait. Keep the PR number.
3. Run the `reviewer` on the PR. If it requests changes, ask the `fixer` to address them on the same branch, then run the `reviewer` again. Stop after 3 rounds and ask the owner.
4. If the change touches what a project-specific QA agent covers (see the profile), run it before the final review.
5. Once approved, merge per **profile: feature merge**. Default, auto-merge when CI is green:
   - `gh pr merge <n> --auto --rebase` (or the method in the profile);
   - if auto-merge is not enabled on the repo, wait for checks with `gh pr checks <n> --watch`, then `gh pr merge <n> --rebase` if all are green;
   - never merge with a failing or pending required check, and never into a long-lived branch other than the integration branch.
6. When the PR is merged, close the issue (`gh issue close <n> --reason completed`) unless **profile: issue closing** says a workflow does it.
7. Report to the owner in French, in 3 lines max: root cause, PR, merge status.
