import { describe, expect, it } from "vitest";

import {
  ANSWER,
  NAME,
  PAYMENT,
  PROJECT,
  SERVICE,
  SHOP,
  STRIPE,
  add,
  applied,
  built,
  choose,
  install,
  lockOf,
  withPayment,
  withShop,
} from "./brought-services.fixture";
import { messageText } from "./messages";

// The services an extension brings (ADR 0110): who shares one, who asks for it, who answers it.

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

  it.each([
    ["a function", `"send-now":`, "charge:"],
    ["a function", `"a: 1, b":`, "charge:"],
    ["a function the service has itself", "answer:", "charge:"],
    ["a field", `"the amount":`, "amount:"],
  ])("is refused for the name of %s: %s", (_, name, before) => {
    const files = { ...PAYMENT, "src/payment.service.ts": SERVICE.replace(before, name) };
    expect(built("acme/payment", files).problems).toEqual([
      expect.stringContaining("each name a plain word"),
    ]);
  });

  it("leaves a NestJS service alone", () => {
    const nest = { "src/cards.service.ts": "export class CardsService {}\n" };
    expect(built("acme/payment", nest).problems).toEqual([]);
    expect(built("acme/payment", nest).plans[0]!.plan.operations).toHaveLength(1);
  });

  it("is known in the project by the key of its extension", () => {
    expect(lockOf(withPayment)).toMatchObject({
      version: 13,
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

  it("asks for nothing by its types", () => {
    for (const imported of ["import type { payment }", "import { type payment }"]) {
      const files = {
        "src/order.ts": `${imported} from "#extensions/acme/payment";\nexport type Pay = typeof payment;\n`,
      };
      const project = add(withPayment, "ada/shop", files);
      expect(lockOf(project).extensions["ada--shop"]?.asks).toBeUndefined();
      expect(project["packages/ada--shop/src/order.ts"]).not.toContain(".of(");
    }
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

  it.each([`import payment from "./payment.service";`, `import { payment } from "../public";`])(
    "may be the one that brings it: %s",
    (imported) => {
      const own = {
        ...PAYMENT,
        "src/default.answer.ts": `${imported}\n\nexport default payment.answer({ charge: () => ({ id: "1" }) });\n`,
      };
      expect(lockOf(add(PROJECT, "acme/payment", own)).services).toEqual({
        [NAME]: "acme--payment",
      });
    },
  );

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
