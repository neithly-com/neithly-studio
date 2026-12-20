# 0048. Merging branches from the editor

Date: 20 December 2026. Status: accepted on 20 December 2026 (the owner, 19 December). The routes built (#578); the editor and the removal of the merge requests (#577) follow.
Replaces the merge requests of ADR 0029 once they are removed.

## Context

The tool kept merge requests (and mirrored those of GitHub, GitLab and Gitea) to bring a branch into
another. The owner decided that a pull request is the host's business: the tool keeps branches and
merges them through git, with or without a remote.

## Decision

- **A merge is asked by its two branches**, not by a number: `GET …/branch-merges/comparison`,
  `migration-check`, `conflicts`, `conflicts/file` and `POST …/branch-merges/conflicts`, `POST
  …/branch-merges`, all with `?source=&target=`. They are the comparison, the conflicts and the merge
  of ADR 0029 (the executor does the same work), with no row kept and no host asked.
- **The heads the page showed are the guard** (`expected`): a branch that moved is refused (409), as
  before.
- **With a remote**, the branches are fetched first and the target is pushed after the merge; without
  one, nothing is fetched or pushed.
- **A protected environment's branch takes its changes by a merge**, where the console asks to type
  its name; its branch is never the source of a conflict resolution.
- The merge requests stay until #577 removes them: both exist for one release of the code.

## Left for the next pieces

- The editor: merge from the branch menu, with the comparison, the conflicts and their resolution.
- #577: the merge-request pages, routes and table are removed (a migration that drops data, which the
  owner approved on 20 December).
- #579: Dev follows its branch; the other environments are updated by hand.
