import { describe, expect, it } from "vitest";

import type { Api } from "#src/api";
import { unloadedModules } from "#src/modules";

const moduleOf = (imports: string) =>
  `import { Module } from "@nestjs/common";\n${imports}\n@Module({})\nexport class SomeModule {}\n`;

const files: Record<string, string> = {
  "apps/api/src/main.ts": `import { AppModule } from "#src/app.module";\n`,
  "apps/api/src/app.module.ts": moduleOf(
    `import { OrdersModule } from "#src/orders/orders.module";`,
  ),
  "apps/api/src/orders/orders.module.ts": moduleOf(""),
  "apps/api/src/billing/billing.module.ts": moduleOf(""),
};

const api: Api = {
  get: async (path, query) =>
    path.endsWith("/files")
      ? { paths: Object.keys(files) }
      : { content: files[String(query?.path)] ?? null },
  send: async () => ({}),
};

describe("the modules nothing loads", () => {
  it("warns about a module no other module imports, and about no other", async () => {
    const problems = await unloadedModules(api, "p", "main");
    expect(problems.map((problem) => [problem.code, problem.path])).toEqual([
      ["module-not-imported", "apps/api/src/billing/billing.module.ts"],
    ]);
  });

  it("warns about nothing when the list of files is cut short", async () => {
    const cut: Api = { ...api, get: async () => ({ paths: Object.keys(files), truncated: true }) };
    expect(await unloadedModules(cut, "p", "main")).toEqual([]);
  });
});
