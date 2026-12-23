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

`init` names an icon it does not make: add a 256 × 256 PNG at `assets/icon.png`, or `check` says the icon is not a PNG of the extension.

```bash
pnpm neithly-studio extension build <folder>
pnpm neithly-studio extension check <folder>
```

`check` says what is missing before you publish. Then push it to a public GitHub repository and import it in the tool.

## Next

- [Extension SDK](../reference/extensions.md)
