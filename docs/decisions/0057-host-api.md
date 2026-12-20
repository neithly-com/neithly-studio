# 0057. The host of the remote through its API

Date: 20 December 2026. Status: accepted (#570, backlog ID-11). The issue lists four features of
GitHub and GitLab, "through their API": pull requests, webhooks, protected branches and history.

## Context

The issue is short. Three of the four were settled elsewhere, and one was not:

- **Pull requests** are the host's business (ADR 0048): the tool keeps branches and merges them in
  git, the pull request is opened at the host, by the person. Nothing to read.
- **History** is git's: the executor holds every commit of every branch. Asking the host for the
  same commits would give the same answer, later.
- **Webhooks** need the host to reach the tool, which is not always possible (ADR 0029: "there is no
  webhook, because the tool is not always reachable from the internet"). The tool is also fetched
  on demand, so no event is waited for.
- **Protected branches** are the one thing git cannot tell: a protection is a rule of the host. The
  tool has its own flag (`protected`, read-only in the editor), which a push to the host can still
  contradict.

## Decision

The simplest reading: use the API of the host where git cannot answer. The tool reads whether the
host protects the branch of each environment (`GET /projects/:id/repository/branches/protection`),
for GitHub (including Enterprise, `/api/v3`) and GitLab, with the token of the remote, sent only to
the host it was given for (ADR 0029). The settings of the repository show it beside the tool's own
flag, and flag a branch the tool protects and the host leaves open.

- **Read only.** The tool never creates or changes a rule of the host.
- **A repository not visible is not an open branch.** GitLab answers 404 for a branch that is not
  protected and for a project the token cannot see: the project is read first. GitHub's branch route
  says `protected` itself.
- **`unknown` says why** (token without the right, repository not visible, host unreachable), in a
  few words; Gitea, Forgejo and plain git servers read `unsupported`, and a project without a remote
  `no_remote`.

## Consequences

- No new table, variable or dependency. Calls go through the same `HostClient` as the recognition of
  the host (addresses allowed by `ENVIRONMENT_ADDRESSES`, no redirect followed).
- A GitHub token for a private repository needs the right to read branches (a classic `repo` scope
  or a fine-grained "Contents: read"); without it the column says "Not read".

## Set aside

- **Webhooks and pull requests:** see above; revisit if the tool is one day always reachable.
- **Setting the protection from the tool:** a write on the rules of the host asks more rights of the
  token than the tool should hold.
- **Gitea and Forgejo:** their protection routes ask an administrator token; not read for now.
