# 0050. An MCP server for AI assistants

Date: 20 December 2026. Status: accepted on 20 December 2026 (the owner approved the official SDK as
a dependency and a start read only). The read tools and the first write tools are built (#574); the
assistant inside the console is not.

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
- **It reads with the rights of an account** (ADR 0039). `NOCODE_API_KEY` is a key of that
  account (ADR 0053), sent as `Authorization: Bearer` on each call. The role of the key decides
  what is read or done. While the tool has no account, nothing is asked. The key is never printed or
  quoted.
- **Read only, for now**: `list_projects`, `list_applications`, `list_workflows`, `list_routes`,
  `list_runs`, `get_run`, `read_logs`. Every tool is marked `readOnlyHint`, and the API client has
  no verb but GET unless the write tools are on.
- **Write tools, off unless the owner turns them on** (`NOCODE_ALLOW_WRITES=true`): `cancel_run`,
  `pause_run`, `resume_run`, `retry_run`, `relaunch_run` and `set_workflow_enabled`, the actions of
  ADR 0028. Without the variable they are not even offered to the assistant. With it, each is one
  call of the API, sent once, and the API's own rule holds: a reader is refused (403), a developer
  and an admin may act. Their descriptions say they change the environment, and none is marked read
  only. They change no data of the tool: nothing is deleted, no table row or file is touched.
- **The ids are the ones the API gives** (uuids, from `list_projects`): a tool takes them as uuids,
  so that nothing but an id is put in a path.

## Rejected

- **A route `/mcp` in the API.** The session is a cookie of a browser; an assistant has none, and a
  second kind of credential (a key of an account, ADR 0053) is what an assistant carries.
- **A module of the API with the SDK.** It would bring the SDK into the server that holds the
  secrets; a process apart, with the rights of one account, has less to lose.

## Left for the next pieces

- More write tools (edit a draft, commit, insert rows), each with the role it needs.
- The assistant inside the console.
