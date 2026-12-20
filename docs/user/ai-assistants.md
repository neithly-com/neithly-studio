# Working with an AI assistant

The tool has an MCP server, `nocode-mcp`, that lets an AI assistant (Claude, the agent of your
editor) read your projects: their applications, workflows, routes, runs and logs. It only reads,
with the rights of the account you give it. It writes nothing.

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
2. In **Preferences > API keys**, make a key: give it a name, check **Read only** if the assistant
   should only read, and copy its text: it is shown once, and the tool keeps no copy.
3. Tell your assistant to start it. For Claude Code:

```bash
claude mcp add nocode \
  --env NOCODE_URL=http://localhost:3000 \
  --env NOCODE_API_KEY=nck_… \
  -- node /path/to/repository/packages/mcp/dist/nocode-mcp.js
```

`NOCODE_URL` is the address of the API of the tool. The key has the rights of your account, or
those of a Reader when it is read only; it never manages people or other keys. Revoke it in the
same menu when you stop using it: it stops working at once. The menu shows when each key was last
used.

Keep the key out of files you commit.
