# Create an extension

## 1. Start it

From the repository of the tool:

```bash
pnpm neithly-studio extension init <folder> --id <owner>/<name>
```

## 2. Change its route

`init` wrote `src/hello.route.ts` in it. Change what it answers:

```ts
import { defineRoute } from "@repo/extension-sdk";

export default defineRoute({
  method: "GET",
  path: "/<name>",
  summary: "Says hello",
  access: "public",
  handle: () => ({ status: 200, body: { text: "Hello" } }),
});
```

The path is also listed in `permissions` of `extension.json`: change both together.

## 3. Build and check

`init` wrote a grey placeholder icon at `assets/icon.png`: replace it with your own 256 × 256 PNG.

```bash
pnpm neithly-studio extension build <folder>
pnpm neithly-studio extension check <folder>
```

`check` says what is missing before you publish. Then push it to a public GitHub repository and import it in the tool.

## Next

- [Extension SDK](../reference/extensions.md)
