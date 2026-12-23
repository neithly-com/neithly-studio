# Connect an AI assistant

An assistant can read your projects, and change them if you allow it.

## 1. Build the server

The server is built from the code of the tool, which the Docker image does not give. You need Node and pnpm:

```bash
git clone https://github.com/neithly-com/neithly-studio.git
cd neithly-studio
pnpm install
pnpm --filter @repo/mcp build
```

## 2. Make a key

In **Account > API keys**, type a **Name of the key**, choose **Read only** to start, then **Make an API key**. Copy it: it is shown once.

![The form that makes a read only API key](../images/en/connect-an-ai-assistant-key.webp)

## 3. Declare it to the assistant

For Claude Code:

```bash
claude mcp add neithly-studio \
  --env NEITHLY_STUDIO_URL=http://localhost:3000 \
  --env NEITHLY_STUDIO_API_KEY=nsk_… \
  -- node /path/to/repository/packages/mcp/dist/neithly-studio-mcp.js
```

To let it act, use a **Read and write** key and add `NEITHLY_STUDIO_ALLOW_WRITES=true`. It can then change running environments: give it only to an assistant you trust.

## Next

- [Working with an AI assistant](../ai-assistants.md)
