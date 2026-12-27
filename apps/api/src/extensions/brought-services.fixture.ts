import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { buildPlans } from "@repo/extensions/build";

import { relatedModule } from "#src/extensions/modules.fixture";

/** `payment`, which brings a service (ADR 0110), and `shop`, which asks for it. */
export function broughtServiceModules(folder: string) {
  const modules = {
    payment: {
      "public.ts": `export { default as payment } from "./src/payment.service";\n`,
      "src/payment.service.ts": `import { service } from "@neithly-com/sdk";
import { z } from "zod";

export default service("Payments", { charge: { input: { amount: z.number() }, output: {} } });
`,
    },
    shop: {
      "src/order.ts": `import { payment } from "#extensions/alice/payment";\n\nexport default payment;\n`,
    },
  };
  for (const [id, files] of Object.entries(modules)) {
    relatedModule(join(folder, id), id, {
      engines: { "neithly-studio": ">=2026.12.28" },
      ...(id === "payment"
        ? { permissions: { services: ["payment"] } }
        : { requires: [{ extension: "alice/payment" }] }),
    });
    for (const [path, content] of Object.entries(files)) {
      writeFileSync(join(folder, id, path), content);
    }
    const [built] = buildPlans({ id: `alice/${id}`, targets: ["nestjs"] }, files).plans;
    if (!built) throw new Error(`the module ${id} has no plan`);
    writeFileSync(join(folder, id, "plans/default.json"), JSON.stringify(built.plan));
  }
}
