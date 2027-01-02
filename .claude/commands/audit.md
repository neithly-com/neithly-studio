---
description: Run one audit or all audits from the shared audit sheets (interface, tests, security, ...).
argument-hint: <audit name or number | all>
---
<!-- Generated from the owner's second brain by its scripts/sync-agents.mjs. Do not edit here:
edit the second brain, then sync again. -->

`<second-brain>` is the owner's second brain: `G:\Projets\second-brain` on the owner's PC; in a
cloud session, the `second-brain` repository cloned beside this one. If it is not there, say so
in your report and go on with the repository's own rules.

You run the audit(s) named by "$ARGUMENTS" (a name, a number from 1 to 15, a few of them, or `all`). The owner may say it in plain words ("do the interface audit", "do all audits"): map it to the list.

1. Read `<second-brain>/resources/audits/README.md` (the list, the common rules, the report format), then the sheet of each audit asked for, then the project page `<second-brain>/projects/<repo>/audits.md` (`<repo>` = repo root folder name; if that folder has no such page, use the folder in `projects\` whose profile names this repo) and the project profile `agents-config.md`. Read the notes of pitfalls named by the sheet and the previous report of the same audit: they are the checklist, never a list kept in this command.
2. An audit changes no code. It needs the proof its sheet asks for (real screens, real runs, real measures). A report built from a text search alone, without opening or running the tool, is rejected: start again.
3. For one audit, run it yourself or with the agent that fits (`test-plan` for tests, `reviewer` read-only for code, and so on), on the model its agent file names. For `all`, run them in groups of 5 at most at the same time (one agent or thread each), start only what changed since the last report in full, and never start one twice.
4. Write each report where the project page says, in the common format: sorted by severity, one proof per finding, and what is fixed / remains / new since the previous report. The security report stays private: never in a repository, issue or pull request.
5. Then fix what is safe with `/fix` (fixer, then reviewer, auto-merge when CI is green). Ask the owner before anything important: a screen, a rule, a new brick, data, a dependency, an API contract, a deletion. A new screen or brick needs a validated mockup before code. Every finding ends fixed or in an issue; add each new pitfall to the right note of `resources/dev`.
6. Run `/end-session`, then report to the owner in French: what was found, what was fixed and merged, what is in an issue, what waits for them, and one line: agents used, new bricks, gaps with the mockups.
