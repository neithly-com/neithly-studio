# 0034. One Dev per project, each person's own Local, and merged saves

Date: 20 December 2026. Status: accepted on 20 December 2026. Shared Dev and own Local are built (#614); merged saves are not yet
built (#615), epic #613. Completes ADR 0020 on who shares Local and Dev.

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

## Rejected

- One Dev per person: the load of the server grows with the team.
- The last save wins: it loses work without a word.

## Consequences

- The user guide says how Dev and Local are shared, and how to work on Local from an IDE.
- The editor learns of the saves of others on its branch (`apps/web`, the API and the executor).
