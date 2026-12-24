# 0066. Access by project, and invitation links that can be read again

Date: 22 December 2026. Status: accepted, built (#1041). Changes two points of 0039: a member no
longer reaches every project, and the link of an invitation is no longer shown only once.

## Context

Accounts (0039) gave the tool roles, which say _what_ someone may do, and nothing says _where_:
every account sees every project. A team that builds for several clients cannot show one of them
only their own project. The owner asked (R11, R12) that members see only the projects they are
assigned to, that admins see all of them and alone create projects, that an invitation carries its
projects, and that a link that waits can be read again, by the admins alone.

## Decision

### Who reaches which project

- **A member of a project** is a row of `project_members` (project, account), gone with either
  (cascade). It holds no role: the role stays the one of the account, everywhere the same.
- **An admin reaches every project** and needs no row. **A developer or a reader reaches the
  projects they are assigned to**, and none by default.
- **Only an admin creates a project**, with a session or with an API key of theirs that may write.
  So this route does not use `@AdminOnly()`, which refuses every key (0053), but `@AdminRole()`: a
  key stays unable to reach the people, and an admin's script may still make a project.
- **A project someone does not reach does not exist for them**: its routes answer the 404
  `no_such_project` of an unknown id, not a 403, which would tell that it exists.

### Where it is checked

- **In the global guard**, after the session and the role. A route whose path holds `:projectId`
  is checked there, whatever its controller: the relay of the admin API, the repository, the
  drafts, the merges, Dev, the test mode, the extensions of a project. A new route is closed
  without its author thinking of it. A test walks the routes of the application and fails for a
  path under `projects/` whose parameter has another name.
- **A project named in a body** is not seen by the guard. One route does it, the test of a
  connection with the key the tool keeps (`POST /connection-tests`): it asks the same check, and
  answers 404. Another route that takes a project in its body must ask it too.
- **The WebSocket of the language server** passes no guard: its upgrade asks the same check, and
  answers 404.
- **What spans the projects is filtered by the same service**: the list of the projects, and the
  applications that use an extension. Removing an extension used in a project the caller does not
  reach is still refused, without naming that project.
- **API keys, and so the MCP server, need nothing of their own**: a key acts as its account, so it
  reaches the projects of its account and no other. The role asked is the one of the account, not of
  the request: a read only key of an admin acts as a reader, and still reads every project.
- **The executor does not know the members.** Only the API calls it, with its secret (0020).
- **A name is taken once, over all projects**, or the lists could not tell them apart. Renaming
  to the name of a project someone does not reach is therefore refused, which tells them that one
  has it: accepted, as the price of the rule. The refusal gives neither its identifier nor its
  name as it is written; who reaches it is told both.
- **It is read from the database at each request**, as the role is: a change applies at the next
  one. An editor already open keeps its language server until it is closed, as after a sign-out.
- Before the first account, nothing answers (0088, which replaces the opening of 0039).

### Assigning

- **From People**, an admin sets the role and the projects of a person together, in one
  transaction. The list sent replaces the one kept, so that two admins end on one of their lists,
  never on a mix. A project that is gone answers 404 and nothing changes.
- **The rows of someone who becomes an admin stay**, without effect: becoming a developer again
  gives them back.
- **Handing the admin role over** (0061) assigns every project to the one who steps down: they
  keep what they worked on, and the new admin takes away what they want.
- **Changing the members is not for an API key**, as everything about the people.

### Invitations

- **An invitation carries projects** (`invitation_projects`), and the account it makes is assigned
  to them in the transaction that uses the link up, by password or by GitHub. A project deleted
  meanwhile leaves the invitation. An invitation for an admin carries none. One for a developer or
  a reader may carry none: a tool may have no project yet.
- **Its link can be read again** by the admins, until it is used, revoked or ended (7 days). The
  token is kept a second time, sealed with `ENVIRONMENT_KEYS_SECRET` (AES-256-GCM, the vault of the
  keys of the environments) and bound to its invitation. The link is still found by its SHA-256.
- **The list of what waits says what each link is**: the role, the projects, who made it, when it
  was made and when it ends. It stays `@AdminOnly()`, in the API as in the console.
- **A link that cannot be opened** (made before this record, or sealed with another secret) is
  listed without its address: it still works for whoever has it, and can be revoked.

### The trade-off of the sealed token

With a hash alone, nobody could take a link out of the tool, the owner included. Now whoever holds
both the database _and_ the secret can read the links that wait. The secret is kept apart from the
database, and whoever has both already reads the admin keys of every environment; a link lasts 7
days and serves once. A copy of the database alone still opens nothing. An admin can also take the
link another admin made, which gives them nothing they could not make themselves.

## Existing installations

The migration only adds: `project_members`, `invitation_projects`, and the nullable column
`invitations.token`. **It assigns nobody.** After the update, the developers and readers of an
installation see no project until an admin assigns them. Assigning everyone to everything would
keep the old behaviour, but silently: an admin would believe the projects are closed while they are
open. The guide and the notes of the release say it.

## Rejected

- **A role by project** (developer here, reader there). Nobody asked for it, and it makes "what may
  this person do" a question with as many answers as projects. The table can take a column later.
- **A check in each service or a decorator on each route.** About a hundred routes, and the one
  forgotten is a leak.
- **Row-level security in Postgres.** The API connects as one user, and the repositories are in the
  executor, which it would not cover.
- **403 on a project of others.** It tells which ids exist.
- **Making a new link instead of reading the old one.** The one already sent would stop working.

## Consequences

- The contract changes: `Person` gains its projects, the change of a role takes projects too, a new
  invitation takes projects, and an invitation listed gives its link, projects and author.
- One read more by request on a project, for those who are not admins, on the primary key.
- Deleting a project, and importing or removing an extension of the tool, stay with the developers
  as before: this record does not change what a role may do besides creating a project.
- Not here: groups of people, and assigning people from the settings of a project.
