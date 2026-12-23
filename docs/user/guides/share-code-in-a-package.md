# Share code in a package

A package holds code that several applications use.

## 1. Create the package

In the explorer, create `packages/money/package.json`, then `packages/money/src/index.ts` with your code.

```json
{
  "name": "@repo/money",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" }
}
```

## 2. Use it

In the `package.json` of each application, add `"@repo/money": "workspace:*"` to `dependencies`, then import `@repo/money`.

## 3. Commit

The tool writes `pnpm-lock.yaml` again after the commit.

A package your code brings from npm goes in the same `dependencies`, with its version. The interface does not add one for you yet.

## Next

- [Projects](../projects.md)
