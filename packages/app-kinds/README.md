# @repo/app-kinds

The kinds of application the platform knows (ADR 0032): how a folder of `apps/` is recognised,
the family it belongs to (an API or a web app) and what it can do. Its root is browser-safe.

```ts
import { detectKind, servesAdmin } from "@repo/app-kinds";

detectKind("package.json", new Set(["@nestjs/core", "@repo/workflow"]))?.id; // "nestjs"
servesAdmin({ type: "web" }); // false: the platform only asks its address whether it answers
```

Code elsewhere asks what an application can do (`familyCan`, `servesAdmin`), never which framework
it is. The tool's own kinds, NestJS and Vite, are in `APP_KINDS`; every other comes from an
extension (ADR 0036):

- `@repo/app-kinds/extension`: the format of an `extension.json` (`extensionSchema`) and the kind
  it brings (`kindOfExtension`).
- `@repo/app-kinds/store`: `ExtensionStore`, the extensions imported into a folder, Node only.
- `@repo/app-kinds/fixtures`: a folder of extensions as an import leaves them, for the tests.

The official extensions live in `neithly-com/nocode-platform-extensions`, not here.
