# Working with an AI assistant

The tool has an MCP server, `nocode-mcp`, that lets an AI assistant (Claude, the agent of your
editor) read your projects: their applications, workflows, routes, runs and logs. It only reads,
with the rights of the account you give it. By default it writes nothing.

## What the assistant can read

| Tool                | What it gives                                                       |
| ------------------- | ------------------------------------------------------------------- |
| `list_projects`     | The projects, with their applications and their environments        |
| `list_applications` | The applications of a project                                       |
| `list_workflows`    | The workflows an environment runs, and how many runs are active     |
| `list_routes`       | The routes an API of an environment serves                          |
| `list_runs`         | The runs of an environment, by workflow or status, a page at a time |
| `get_run`           | One run, with its steps and its error                               |
| `read_logs`         | The last lines an API wrote, by level, words or run                 |

## Set it up

1. In the repository of the tool, build the server: `pnpm --filter @repo/mcp build`.
2. Create an account for the assistant in **People** (a Reader is enough: it only reads).
3. Tell your assistant to start it. For Claude Code:

```bash
claude mcp add nocode \
  --env NOCODE_URL=http://localhost:3000 \
  --env NOCODE_EMAIL=assistant@example.com \
  --env NOCODE_PASSWORD=… \
  -- node /path/to/repository/packages/mcp/dist/nocode-mcp.js
```

`NOCODE_URL` is the address of the API of the tool. An account that signs in by passkey or GitHub
has no password: give `NOCODE_SESSION` instead, the value of the `nocode_session` cookie of a
browser signed in as that account.

Keep the password out of files you commit. The assistant sees what the account sees, so give it an
account that sees only what you want it to read.

## Letting it act

By default the assistant only reads. Set `NOCODE_ALLOW_WRITES=true` in the same environment to give
it the tools that act on runs and workflows, the same actions as the buttons of a run:

| Tool                   | What it does                                            |
| ---------------------- | ------------------------------------------------------- |
| `cancel_run`           | Cancels a run (a run in flight finishes its step first) |
| `pause_run`            | Pauses a run                                            |
| `resume_run`           | Resumes a paused run                                    |
| `retry_run`            | Retries a failed run from the step that failed          |
| `relaunch_run`         | Starts a new run with the same input                    |
| `set_workflow_enabled` | Cuts a workflow (no new run) or lets it go on again     |

The account must be a Developer or an Admin: a Reader is refused by the tool, whatever the
assistant asks. These actions change a running environment, so give them only to an assistant you
trust with it.

## Writing code

With writes allowed, the assistant works on the code as you do in the editor: it changes files on a
branch as drafts, then commits them. It may work on any branch except those of a protected
environment, which the tool refuses.

| Tool                                                         | What it does                                                         |
| ------------------------------------------------------------ | -------------------------------------------------------------------- |
| `list_branches`, `list_files`, `list_directory`, `read_file` | Read the repository (`read_file` gives the draft first)              |
| `list_drafts`, `read_index`                                  | What is not committed yet; the elements and the problems of a branch |
| `write_file`                                                 | Creates or replaces a file; TypeScript is formatted, then checked    |
| `move_file`, `delete_file`                                   | Moves or deletes a file, as drafts                                   |
| `commit_changes`                                             | Commits the drafts, with the account as the author                   |
| `create_branch`, `compare_branches`, `merge_branches`        | Branches, as in the editor                                           |

Each `write_file` is read again by the checks of the editor and answers with their problems, with
the place and the sentence you would see: the assistant can correct them. Code that cannot even be
parsed is refused with the formatter's message, and nothing is saved.

## Creating elements

The same generators as the **new workflow / event / function / table** windows of the editor, with
writes allowed. They find the module, the schema and the controller as the windows do, write all
the files together as drafts, and answer with the editor's problems, if any.

| Tool              | What it creates                                                     |
| ----------------- | ------------------------------------------------------------------- |
| `create_table`    | A table, its columns and relations (by the name of the other table) |
| `create_event`    | An event and its payload                                            |
| `create_function` | A function, for steps that several workflows share                  |
| `create_workflow` | A workflow started by a request (with its route) or by an event     |

Then the assistant fills the steps of a workflow with `write_file` and commits.

## The guide

Ask your assistant to read the guide first: the MCP resource `nocode://guide/build-an-app`, or the
tool `get_guide` for assistants that show tools only. It holds the layout of a project, the steps to
follow, the conventions of workflows and tables with examples, and what the checks of the editor
reject.
