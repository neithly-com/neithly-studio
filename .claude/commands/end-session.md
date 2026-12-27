---
description: Close a work session - write today's journal entry and update the project roadmap in the second brain.
argument-hint: [project]
---
<!-- Generated from the owner's second brain by its scripts/sync-agents.mjs. Do not edit here:
edit the second brain, then sync again. -->

`<second-brain>` is the owner's second brain: `G:\Projets\second-brain` on the owner's PC; in a
cloud session, the `second-brain` repository cloned beside this one. If it is not there, say so
in your report and go on with the repository's own rules.

Second brain: `<second-brain>` (or the current folder if it is the second brain). If it cannot be reached or pushed, put the journal text in your report and say it was not saved.

1. Determine the project: `$ARGUMENTS`, otherwise the current repo name. In the second brain, `git pull --rebase` on `main`.
2. Gather what was done **in this session**: this conversation, and its commits and PRs. Other sessions write their own part, so never list their work as yours.
3. Create or extend `journal/YYYY-MM-DD.md` (template `templates/journal.md`): done, why, where we stopped, next step. Add one `##` section for this session at the end of the file, named after its subject, in about ten lines at most; if it already has one, update it. Never rewrite another session's section.
4. Update `projects/<project>/roadmap.md` only if this session changed the priorities or the current batch, or finished a feature it names. Never write the state of a PR or a task there: GitHub holds it.
5. Check that each real limit, defect or follow-up left has an open issue in the project repo (`resources/dev/conventions-git.md`, "Ce qui est reporté"); search for a similar one first.
6. Move every lesson that applies beyond this session from the journal's "Pièges" lines, and from the reports of `coder` and `fixer` (their Lesson line), into `resources/`: add to the existing note whose subject fits (see `resources/README.md`), or create one and link it there. Each entry says the problem, the fix and where it applies, with no secret and nothing private about security.
7. In the second brain: commit in English with Conventional Commits (e.g. `docs(journal): add 2026-12-21 session`), `git pull --rebase`, `git push origin HEAD:main`. Several sessions write the same day's file: on a conflict, keep both sides.
8. If this session changed a shared agent or command, the sync PR of the project repos is yours: run the `reviewer` on it, then turn on auto-merge once approved.
9. If this runs in a Claude project thread whose end criterion is met (PR merged or deliverable validated), resolve the thread.

Journal, roadmap and resources notes are written in French; commit messages in English. Nothing from the second brain is copied to a project repo. Answer the owner in French.
