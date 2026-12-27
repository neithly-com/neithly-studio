import { describe, expect, it } from "vitest";

import {
  type InstallInput,
  LOCK_FILE,
  planInstall,
  planRemove,
  planServices,
  readLock,
} from "./apply";
import { buildPlans } from "./build";
import { extensionSchema } from "./extension";
import { manifestOf } from "./manifest";
import { messageText } from "./messages";

// The services an extension brings (ADR 0110): who shares one, who asks for it, who answers it.

const PROJECT: Record<string, string> = {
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

const SERVICE = `import { service } from "@neithly-com/sdk";
import { z } from "zod";

export default service("Payments", {
  charge: { input: { amount: z.number() }, output: { id: z.string() } },
});
`;
const PAYMENT = {
  "public.ts": `export { default as payment } from "./src/payment.service";\n`,
  "src/payment.service.ts": SERVICE,
};
const SHOP = {
  "src/order.ts": `import { payment } from "#extensions/acme/payment";\nexport const pay = () => payment.charge({ amount: 1 });\n`,
};
const STRIPE = {
  "src/stripe.answer.ts": `import { payment } from "#extensions/acme/payment";\n\nexport default payment.answer({ charge: () => ({ id: "1" }) });\n`,
};
const NAME = "acme--payment.payment";
const ANSWER = `apps/api/src/${NAME}.answer.ts`;

const built = (id: string, files: Record<string, string>, version = "1.0.0") => {
  const definition = { id, version, name: id, targets: ["nestjs" as const] };
  const { plans, problems } = buildPlans(definition, files);
  const versions = { "acme/payment": "1.0.0" };
  return { files, plans, problems, manifest: manifestOf(definition, files, plans, {}, versions) };
};

const install = (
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
type Install = { version: string; folder: string; allow: string[] };

const reading = (project: Record<string, string>) => ({
  projectFile: (path: string) => project[path],
  sdkFiles: [{ path: "package.json", content: "{}\n" }],
});

function applied(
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
const add = (...input: Parameters<typeof install>) => applied(input[0], install(...input));
const choose = (project: Record<string, string>, who: string | null, service = NAME) =>
  planServices({ services: { [service]: who }, ...reading(project) });
const lockOf = (project: Record<string, string>) => readLock(project[LOCK_FILE]);

const withPayment = add(PROJECT, "acme/payment", PAYMENT);
const withShop = add(withPayment, "ada/shop", SHOP);

describe("an extension that brings a service", () => {
  it("says it in its plan and in what a person reads before they install", () => {
    const { plans, manifest } = built("acme/payment", PAYMENT);
    expect(plans[0]!.plan.operations).toContainEqual({
      op: "service",
      file: "src/payment.service.ts",
      label: "Payments",
    });
    expect(manifest).toMatchObject({
      permissions: { services: ["payment"] },
      engines: { "neithly-studio": ">=2026.12.28" },
    });
  });

  it.each([
    [
      "that public.ts does not share",
      { ...PAYMENT, "public.ts": "export {};\n" },
      /^public\.ts: it/,
    ],
    ["in a file of another name", { "src/payment.ts": SERVICE }, /^src\/payment\.ts: service\(…\)/],
    [
      "whose text is made elsewhere",
      { ...PAYMENT, "src/payment.service.ts": SERVICE.replace(`"Payments"`, "LABEL") },
      /no export default service/,
    ],
    [
      "that says its own name",
      { ...PAYMENT, "src/payment.service.ts": SERVICE.replace("});", `}, { name: "email" });`) },
      /no export default service/,
    ],
    [
      "that takes its fields from another file",
      { ...PAYMENT, "src/payment.service.ts": `import { a } from "./a";\n${SERVICE}` },
      /it imports/,
    ],
  ])("is refused for a service %s", (_, files, problem) => {
    expect(built("acme/payment", files).problems).toEqual([expect.stringMatching(problem)]);
  });

  it("leaves a NestJS service alone", () => {
    const nest = { "src/cards.service.ts": "export class CardsService {}\n" };
    expect(built("acme/payment", nest).problems).toEqual([]);
    expect(built("acme/payment", nest).plans[0]!.plan.operations).toHaveLength(1);
  });

  it("is known in the project by the key of its extension", () => {
    expect(lockOf(withPayment)).toMatchObject({
      version: 12,
      extensions: {
        "acme--payment": {
          brings: [{ service: NAME, file: "src/payment.service.ts", label: "Payments" }],
        },
      },
    });
    expect(withPayment["packages/acme--payment/src/payment.service.ts"]).toContain(
      `}, { name: "${NAME}" });`,
    );
  });

  it("may ask for its own service", () => {
    const own = {
      ...PAYMENT,
      "src/retry.ts": `import payment from "./payment.service";\nexport const retry = () => payment.charge({ amount: 1 });\n`,
    };
    const project = add(PROJECT, "acme/payment", own);
    expect(lockOf(project).extensions["acme--payment"]).toMatchObject({
      asks: [NAME],
      allows: [NAME],
    });
    expect(project["packages/acme--payment/src/retry.ts"]).toContain(
      `const payment = projectPayment.of("acme--payment");`,
    );
  });
});

describe("an extension that asks for the service of another", () => {
  it("waits for the agreement of the project, and says that nobody answers", () => {
    const refused = install(withPayment, "ada/shop", SHOP, { allow: [] });
    expect(refused.warnings).toEqual(
      expect.arrayContaining([
        messageText({ code: "serviceNotAllowed", id: "ada/shop", service: NAME }),
      ]),
    );
    expect(lockOf(applied(withPayment, refused)).extensions["ada--shop"]).toMatchObject({
      asks: [NAME],
    });
    expect(install(withPayment, "ada/shop", SHOP).warnings).toEqual([
      messageText({ code: "serviceMissing", id: "ada/shop", service: NAME, folder: "api" }),
    ]);
  });

  it("carries its key in each call", () => {
    expect(withShop["packages/ada--shop/src/order.ts"]).toContain(
      [
        `import { payment as projectPayment } from "@repo/acme--payment/public";`,
        "",
        "// What this extension asks of the project, which agrees to it in Project settings, Services.",
        `const payment = projectPayment.of("ada--shop");`,
      ].join("\n"),
    );
    expect(withShop["apps/api/src/extensions.ts"]).toContain(`allows: ["${NAME}"]`);
  });

  it.each([
    [
      "with optional",
      `import { optional } from "@neithly-com/sdk";\nconst shop = optional("#extensions/acme/payment");\nexport const pay = () => shop?.payment.charge({ amount: 1 });\n`,
    ],
    ["handed on to another file", `export { payment } from "#extensions/acme/payment";\n`],
  ])("is refused when it takes it %s", (_, text) => {
    expect(install(withPayment, "ada/shop", { "src/order.ts": text }).problems).toEqual([
      messageText({ code: "serviceNotRead", id: "ada/shop", service: NAME, file: "src/order.ts" }),
    ]);
  });

  it("is refused once what it imports has become a service", () => {
    const before = { "public.ts": "export const payment = { charge: (_: unknown) => 1 };\n" };
    const project = add(add(PROJECT, "acme/payment", before), "ada/shop", SHOP);
    expect(install(project, "acme/payment", PAYMENT, { version: "1.1.0" }).problems).toEqual([
      messageText({ code: "serviceNotRead", id: "ada/shop", service: NAME, file: "src/order.ts" }),
    ]);
  });
});

describe("who answers a service an extension brings", () => {
  it("is the first extension that can", () => {
    const result = install(withShop, "ada/stripe", STRIPE);
    expect(result.warnings).toEqual([
      messageText({ code: "serviceTaken", name: "ada/stripe", service: NAME }),
    ]);
    const project = applied(withShop, result);
    expect(lockOf(project).services).toEqual({ [NAME]: "ada--stripe" });
    // An answer is the service itself: no key in it.
    expect(project["packages/ada--stripe/src/stripe.answer.ts"]).not.toContain(".of(");
  });

  it("may be the one that brings it", () => {
    const own = {
      ...PAYMENT,
      "src/default.answer.ts": `import payment from "./payment.service";\n\nexport default payment.answer({ charge: () => ({ id: "1" }) });\n`,
    };
    expect(lockOf(add(PROJECT, "acme/payment", own)).services).toEqual({ [NAME]: "acme--payment" });
  });

  it("may be the project, in a file to fill in where the extension is", () => {
    const project = applied(withShop, choose(withShop, "project"));
    expect(project[ANSWER]).toContain(`import { payment } from "@repo/acme--payment/public";`);
    expect(project[ANSWER]).toContain(
      "  // charge: async ({ amount }) => { … }\n  charge: todo,\n",
    );
    expect(project[`apps/shipping/src/${NAME}.answer.ts`]).toBeUndefined();
    expect(project["apps/api/src/extensions.ts"]).toContain(
      `import acmePaymentPaymentAnswer from "#src/${NAME}.answer";`,
    );
  });

  it("is refused for a service no extension of the project brings", () => {
    expect(choose(withShop, "project", "acme--gone.payment").problems).toHaveLength(1);
    expect(choose(PROJECT, "project").problems).toHaveLength(1);
  });
});

describe("a service its extension takes back", () => {
  const answered = applied(withPayment, choose(withPayment, "project"));
  const remove = (project: Record<string, string>) =>
    planRemove({ slug: "acme--payment", deleteTables: false, ...reading(project) });

  it("takes the answer nobody filled in with it", () => {
    const project = applied(answered, remove(answered));
    expect(project[ANSWER]).toBeUndefined();
    expect(lockOf(project).services).toBeUndefined();
  });

  it("stays while the code of the project answers it", () => {
    const filled = { ...answered, [ANSWER]: `${answered[ANSWER]}// mine\n` };
    const problem = messageText({ code: "serviceInUse", service: NAME, path: ANSWER });
    expect(remove(filled).problems).toEqual([problem]);
    expect(
      install(filled, "acme/payment", { "src/a.ts": "export {};\n" }, { version: "2.0.0" })
        .problems,
    ).toEqual([problem]);
  });
});

describe("a new version of a service", () => {
  const update = (text: string) =>
    install(
      withShop,
      "acme/payment",
      { ...PAYMENT, "src/payment.service.ts": text },
      { version: "1.1.0" },
    ).problems;
  const said = { name: "acme/payment", version: "1.1.0", service: NAME };

  it("may gain an optional field", () => {
    expect(
      update(SERVICE.replace("z.number() }", "z.number(), note: z.string().optional() }")),
    ).toEqual([]);
  });

  it.each([
    ["a field more", "z.number() }", "z.number(), note: z.string() }", "charge.note"],
    ["a field less", "{ amount: z.number() }", "{}", "charge.amount"],
    ["another type", "z.number()", "z.string()", "charge.amount"],
    ["another name", "charge:", "pay:", "charge"],
  ])("is refused for %s", (_, before, after, field) => {
    expect(update(SERVICE.replace(before, after))).toEqual([
      messageText({ code: "serviceField", ...said, field }),
    ]);
  });

  it("is refused for what it gives whole", () => {
    expect(update(SERVICE.replace("{ id: z.string() }", "z.string()"))).toHaveLength(1);
  });

  it("is the same one wherever its file goes", () => {
    const moved = {
      "public.ts": `export { default as payment } from "./payment.service";\n`,
      "payment.service.ts": SERVICE.replace("z.number()", "z.string()"),
    };
    expect(install(withShop, "acme/payment", moved, { version: "1.1.0" }).problems).toEqual([
      messageText({ code: "serviceField", ...said, field: "charge.amount" }),
    ]);
  });
});
