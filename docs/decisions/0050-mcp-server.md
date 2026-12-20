# 0050. An MCP server for AI assistants

Date: 20 December 2026. Status: accepted on 20 December 2026 (the owner approved the official SDK as
a dependency and a start read only). The read tools, the write tools, the code and element tools and
the guide are built (#574); the assistant inside the console is not.

## Context

An AI assistant (Claude, an editor's agent) should work on a project with the tool: see its
applications, its workflows, its routes, its runs and their logs. MCP (Model Context Protocol) is
the way assistants call tools.

## Decision

- **A package of its own, `packages/mcp`, the `nocode-mcp` command**, bundled by Rspack like the
  `nocode` command (ADR 0044). It speaks MCP over stdio: the assistant starts it. It uses the
  official SDK, `@modelcontextprotocol/sdk` (version in the catalog, a release of more than a day).
- **It is a client of the API, not a second door to the data.** Each tool reads one route of the API
  and gives its JSON; nothing is read from the database, the executor or an environment directly.
  Whatever the API refuses, the server refuses.
- **It reads with the rights of an account** (ADR 0039). `NOCODE_EMAIL` and `NOCODE_PASSWORD` sign
  it in as that account, or `NOCODE_SESSION` carries a session token; it sends the session cookie
  on each call and signs in again when the session ended. The role decides what is read. While the
  tool has no account, nothing is asked. The password is never printed or quoted.
- **Read only, for now**: `list_projects`, `list_applications`, `list_workflows`, `list_routes`,
  `list_runs`, `get_run`, `read_logs`. Every tool is marked `readOnlyHint`, and the API client has
  no verb but GET (apart from the sign in).
- **Write tools, off unless the owner turns them on** (`NOCODE_ALLOW_WRITES=true`): `cancel_run`,
  `pause_run`, `resume_run`, `retry_run`, `relaunch_run` and `set_workflow_enabled`, the actions of
  ADR 0028. Without the variable they are not even offered to the assistant. With it, each is one
  call of the API, sent once, and the API's own rule holds: a reader is refused (403), a developer
  and an admin may act. Their descriptions say they change the environment, and none is marked read
  only. They change no data of the tool: nothing is deleted, no table row or file is touched.
- **The code, as the editor does it** (the owner, 20 December: the assistant may write code, on any
  branch but the protected ones). A write is a **draft** of a branch, then `commit_changes` commits
  the drafts: the routes of the explorer and the editor, nothing new in the API. `write_file`
  sends TypeScript through the project's formatter first (a file it cannot parse is refused with
  its exact message, nothing saved), saves the draft, then reads it with the parser and the checks
  of the editor (`@repo/element-index`, bundled) and returns their problems, so that the assistant
  fixes them by writing again. Other tools: `list_branches`, `list_files`, `list_directory`,
  `read_file` (the draft first), `list_drafts`, `read_index`, `compare_branches`, `move_file`,
  `delete_file`, `create_branch`, `merge_branches`. A protected branch is refused by the API (409),
  as in the editor. There is no « switch »: every tool takes the branch it works on.
- **Elements are made by the generators of the editor**: `create_table`, `create_event`,
  `create_function` and `create_workflow` call `@repo/element-index` (the same functions the « new
  element » windows call), after finding the nearest module of the folder, the schema, the
  controller and the event as the windows do. The files are formatted and saved as drafts, all or
  none, and the checks of the editor read them again. A table is a file in `packages/db/src/tables`
  listed in the schema; its migration is written when the drafts are committed, as in the editor.
  Editing the steps of a workflow is done by `write_file`, with the guide.
- **A guide for the assistant**: the MCP resource `nocode://guide/build-an-app`, and the tool
  `get_guide` for the clients that show tools and not resources (the same text). It says how a
  project is laid out, the loop to follow (branch, create, write, fix the problems, commit, check,
  merge), the conventions of workflows with an example, and what the checks reject. What can be
  generated is: the examples are what the generators of the editor write, the lists of types are
  theirs, and the rules are the sentences of the checks (`element-index/words.json`). The workflow
  example written by hand is read by the checks in a test, so that it stays valid. Each tool's
  description gives an example of its arguments.
- **The commit author is the account** the server is signed in as.
- **The ids are the ones the API gives** (uuids, from `list_projects`): a tool takes them as uuids,
  so that nothing but an id is put in a path.

## Rejected

- **A route `/mcp` in the API.** The session is a cookie of a browser; an assistant has none, and a
  second kind of credential (a token of an account) needs a table and a migration. The sign in with
  the e-mail and password needs neither.
- **Tokens of an account for assistants.** The right answer once the write tools exist (a token
  that can be revoked and limited); not needed to read.
- **A module of the API with the SDK.** It would bring the SDK into the server that holds the
  secrets; a process apart, with the rights of one account, has less to lose.

## Left for the next pieces

- A move or a deletion does not rewrite the imports of the other files: the assistant does it with
  `write_file`.
- Tokens of an account, for accounts that sign in by passkey or GitHub only (they have no password
  to give the server, so they use `NOCODE_SESSION` until then).
- The assistant inside the console.
