import { type InstallInput, planInstall } from "./apply";
import { buildPlans } from "./build";
import { extensionSchema } from "./extension";

// An extension with workflows (ADR 0097), installed in a project whose API has the engine.

export const KEY = "acme--stripe";
export const SDK = `import { event, workflow } from "@neithly-com/sdk";\n`;
export const PAID = `${SDK}import { z } from "zod";\nexport default event("Payment received", { orderId: z.string() });\n`;
export const THANK = `${SDK}import paid from "./paid.event";\nexport default workflow("Thank", { on: paid }, () => 1);\n`;
export const CLEAN = `${SDK}export default workflow("Clean up", { every: "day at 8:00" }, () => 1);\n`;
export const FILES = { "src/paid.event.ts": PAID, "src/thank.workflow.ts": THANK };

export const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": "catalog:\n  zod: ^4.6.7\n",
  "apps/api/package.json": `{ "name": "api" }\n`,
  "apps/api/src/app.module.ts": `import { Module } from "@nestjs/common";\n\n@Module({ imports: [] })\nexport class AppModule {}\n`,
  "apps/api/src/workflows/workflows.module.ts":
    "export class WorkflowsModule {\n  static forFeature({ events }) {}\n}\n",
  "packages/workflow/src/registry.ts": "schedule?: string;\n",
};
export const LIST = "apps/api/src/extensions.ts";

export function install(
  files: Record<string, string>,
  project = PROJECT,
  input: Partial<InstallInput> = {},
) {
  const [built] = buildPlans({ id: "acme/stripe", targets: ["nestjs"] }, files).plans;
  if (!built) throw new Error("The extension has no plan");
  const result = planInstall({
    extension: extensionSchema.parse({
      manifest: 2,
      kind: "module",
      id: "acme/stripe",
      name: "Stripe",
      version: "1.0.0",
      targets: ["nestjs"],
    }),
    plan: built.plan,
    settings: {},
    apps: [{ folder: "api", kind: "nestjs" }],
    source: { repository: "acme/stripe", folder: "", commit: "c".repeat(40) },
    extensionFile: (path) => files[path],
    projectFile: (path) => project[path],
    sdkFiles: [{ path: "src/index.ts", content: "export {};\n" }],
    ...input,
  });
  return { ...result, after: applied(project, result.changes) };
}

export function applied(
  project: Record<string, string>,
  changes: { path: string; content: string | null }[],
) {
  const next = { ...project };
  for (const { path, content } of changes) {
    if (content === null) delete next[path];
    else next[path] = content;
  }
  return next;
}
