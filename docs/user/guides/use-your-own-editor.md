# Work in your own editor

The project is a normal TypeScript repository. You need Node 26, pnpm 12 and Docker.

## 1. Get the code

Clone the remote repository. Without a remote, download the code from the branch menu of the editor.

## 2. Run it

```bash
pnpm install
pnpm bootstrap
pnpm dev
```

`pnpm install` also downloads the Node version the project pins, even when you have it: behind a proxy, allow that download.

## 3. Send your work back

Commit and push your branch. The tool shows what you pushed like any other change.

## Next

- [Working on the code yourself](../your-code.md)
