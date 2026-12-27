import { describe, expect, it } from "vitest";

import { planRemove } from "./apply";
import {
  ANSWER,
  NAME,
  PAYMENT,
  SERVICE,
  add,
  applied,
  choose,
  install,
  lockOf,
  reading,
  withPayment,
  withShop,
} from "./brought-services.fixture";
import { messageText } from "./messages";

// A service an extension brings (ADR 0110), once its extension changes or goes.

describe("a service its extension takes back", () => {
  const answered = applied(withPayment, choose(withPayment, "project"));
  const remove = (project: Record<string, string>) =>
    planRemove({ slug: "acme--payment", deleteTables: false, ...reading(project) });

  it("takes the answer nobody filled in with it", () => {
    const project = applied(answered, remove(answered));
    expect(project[ANSWER]).toBeUndefined();
    expect(lockOf(project).services).toBeUndefined();
  });

  it("takes it with it though the service has gained an optional field since", () => {
    const noted = SERVICE.replace("z.number() }", "z.number(), note: z.string().optional() }");
    const files = { ...PAYMENT, "src/payment.service.ts": noted };
    const project = add(answered, "acme/payment", files, { version: "1.1.0" });
    expect(applied(project, remove(project))[ANSWER]).toBeUndefined();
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

  it.each([
    ["is no longer a service", { "public.ts": "export const payment = { charge: () => 1 };\n" }],
    [
      "has another name",
      {
        "public.ts": `export { default as pay, default as payment } from "./src/pay.service";\n`,
        "src/pay.service.ts": SERVICE.replace("z.number()", "z.string()"),
      },
    ],
  ])("is refused when what others ask for %s", (_, files) => {
    expect(install(withShop, "acme/payment", files, { version: "1.1.0" }).problems).toEqual([
      messageText({ code: "serviceGone", id: "ada/shop", service: NAME }),
    ]);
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
