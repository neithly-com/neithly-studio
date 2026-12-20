# 0055. Dev follows its branch, the other environments are updated by hand

Date: 20 December 2026. Status: accepted (#579, backlog GIT-3).

## Context

Merge requests are gone (ADR 0048): the code moves between branches with the host of the repository
and with branch merges. What remains is who puts a branch in an environment.

## Decision

- **Dev** follows its branch by itself: the executor deploys it at each commit (ADR 0020, 0021).
  Nothing changes.
- **Local, Staging and Production** are updated by hand, from their branch, with the tool the person
  chooses (`pnpm dev`, a host, a CI). The tool deploys none of them and offers no button for it.
- The tool still tells when one has fallen behind: the monitoring page of Staging and Production
  says when the head of their branch is not the commit that an application runs (revision 11 of the
  admin API gives the commit). Local says nothing: its checkout is on the machine of the person and
  may be ahead of the remote.

## Consequences

- The note reads the heads that the repository already lists: no new route, no new column.
- An API older than revision 11 gives no commit: no note.

## Set aside

- **A "deploy" button for Staging and Production:** the tool does not host them (ADR 0020).
- **A note on Local:** a local commit not pushed would read as "behind".
