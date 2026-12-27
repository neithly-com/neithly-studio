import { expect } from "vitest";

import { type InstallInput, LOCK_FILE, planInstall, planServices, readLock } from "./apply";
import { buildPlans } from "./build";
import { extensionSchema } from "./extension";
import { manifestOf } from "./manifest";

// What the tests of the services an extension brings (ADR 0110) install, and where.

export const PROJECT: Record<string, string> = {
  "pnpm-workspace.yaml": `catalog:\n  "@nestjs/common": ^12.3.2\n  zod: ^4.6.7\n`,
  ...Object.fromEntries(
    ["api", "shipping"].flatMap((folder) => [
      [`apps/${folder}/package.json`, `{ "name": "${folder}" }\n`],
      [
        `apps/${folder}/src/app.module.ts`,
        `import { Module } from "@nestjs/common";\n\n@Module({ imports: [] })\nexport class AppModule {}\n`,
      ],
    ]),
  ),
};

export const SERVICE = `import { service } from "@neithly-com/sdk";
import { z } from "zod";

export default service("Payments", {
  charge: { input: { amount: z.number() }, output: { id: z.string() } },
});
`;
export const PAYMENT = {
  "public.ts": `export { default as payment } from "./src/payment.service";\n`,
  "src/payment.service.ts": SERVICE,
};
export const SHOP = {
  "src/order.ts": `import { payment } from "#extensions/acme/payment";\nexport const pay = () => payment.charge({ amount: 1 });\n`,
};
export const STRIPE = {
  "src/stripe.answer.ts": `import { payment } from "#extensions/acme/payment";\n\nexport default payment.answer({ charge: () => ({ id: "1" }) });\n`,
};
export const NAME = "acme--payment.payment";
export const ANSWER = `apps/api/src/${NAME}.answer.ts`;

export const built = (id: string, files: Record<string, string>, version = "1.0.0") => {
  const definition = { id, version, name: id, targets: ["nestjs" as const] };
  const { plans, problems } = buildPlans(definition, files);
  const versions = { "acme/payment": "1.0.0" };
  return { files, plans, problems, manifest: manifestOf(definition, files, plans, {}, versions) };
};

export const install = (
  project: Record<string, string>,
  id: string,
  files: Record<string, string>,
  { version = "1.0.0", folder = "api", allow = [NAME] }: Partial<Install> = {},
) => {
  const { plans, manifest, problems } = built(id, files, version);
  expect(problems).toEqual([]);
  return planInstall({
    extension: extensionSchema.parse(manifest),
    plan: plans[0]!.plan,
    settings: {},
    allow,
    apps: [{ folder, kind: "nestjs" }],
    source: { repository: id, folder: "", commit: "c".repeat(40) },
    extensionFile: (path) => files[path],
    ...reading(project),
  } satisfies InstallInput);
};
export type Install = { version: string; folder: string; allow: string[] };

export const reading = (project: Record<string, string>) => ({
  projectFile: (path: string) => project[path],
  sdkFiles: [{ path: "package.json", content: "{}\n" }],
});

export function applied(
  project: Record<string, string>,
  { changes, problems }: ReturnType<typeof planServices>,
) {
  expect(problems).toEqual([]);
  const next = { ...project };
  for (const { path, content } of changes) {
    if (content === null) delete next[path];
    else next[path] = content;
  }
  return next;
}
export const add = (...input: Parameters<typeof install>) => applied(input[0], install(...input));
export const choose = (project: Record<string, string>, who: string | null, service = NAME) =>
  planServices({ services: { [service]: who }, ...reading(project) });
export const lockOf = (project: Record<string, string>) => readLock(project[LOCK_FILE]);

export const withPayment = add(PROJECT, "acme/payment", PAYMENT);
export const withShop = add(withPayment, "ada/shop", SHOP);
