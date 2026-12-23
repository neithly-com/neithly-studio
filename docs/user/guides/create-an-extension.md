# Create an extension

## 1. Start it

From the repository of the tool:

```bash
pnpm neithly-studio extension init <folder> --id <owner>/<name>
```

## 2. Add a route

Create `src/hello.route.ts` in it:

```ts
import { defineRoute } from "@repo/extension-sdk";

export default defineRoute({
  method: "GET",
  path: "/hello",
  access: "public",
  handle: () => ({ status: 200, body: { hello: "world" } }),
});
```

## 3. Build and check

```bash
pnpm neithly-studio extension build
pnpm neithly-studio extension check
```

`check` says what is missing before you publish. Then push it to a public GitHub repository and import it in the tool.

## Next

- [Extension SDK](../reference/extensions.md)
