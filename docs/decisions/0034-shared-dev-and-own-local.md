# 0034. One Dev per project, each person's own Local, and merged saves

Date: 20 December 2026. Status: accepted on 20 December 2026. Built: shared Dev and own Local (#614), merged saves (#615), epic #613. Completes ADR 0020 on who shares Local and Dev.

## Context

Several people may work on one project. A Dev server per person would multiply the load of the
server with the number of people, and two people who save the same file on the same branch must not
overwrite each other's work.

## Decision

### Dev is shared, Local is one's own

- **A project has a single Dev environment on the server**, shared by everyone who edits the
  project. The load of the server stays bounded.
- **Local is each person's own machine.** What one person does there does not affect the others,
  and they can work from VS Code or any other IDE as well as from the tool. Each person links their
  own Local, independently of the others.
- People may work on different branches, or on the same one.

### Saving a file that others have open

1. The file freezes briefly for the others on the same branch, with a notice of who is saving it.
2. Once saved, the file reloads for everyone with the new version.
3. Unsaved changes of another person are not lost: they are merged with the new version as git does
   a three-way merge. Only the lines both sides changed come up as conflicts, and the person who had
   the unsaved changes chooses.

A save based on a version that changed since it was opened is merged the same way, instead of
overwriting.

### As built (#615)

The simplest design that keeps the promise, chosen alone:

- **A save says the text it was typed over** (`ancestor`, with `previous`). When the draft was saved
  since, the API merges the two texts with the executor (`git merge-file`, `POST merges/texts`) and
  saves the result; the lines both changed carry the conflict markers of a draft, settled before the
  commit. Without `ancestor` the save is still refused (`draft_changed`).
- **The page takes the merged text** when nothing was typed since; else its next save merges again,
  over the same draft, where changes both sides share do not conflict.
- **No freeze and no live "X is saving…"**: a save is a short request, and the merge loses nothing,
  so the file stays editable. The soft lock of ADR 0019 still says a file was edited lately
  elsewhere, and the list of drafts, read again, brings the saves of others to a page with nothing
  typed. A push channel and a name in the notice stay possible later, if needed.

## Rejected

- One Dev per person: the load of the server grows with the team.
- The last save wins: it loses work without a word.

## Consequences

- The user guide says how Dev and Local are shared, and how to work on Local from an IDE.
- The editor learns of the saves of others on its branch (`apps/web`, the API and the executor).
