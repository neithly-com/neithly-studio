import { cpSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { planInstall, planInstallSet, planRemove } from "@repo/extensions/apply";
import { buildPlans } from "@repo/extensions/build";
import { extensionSchema } from "@repo/extensions/extension";
import { manifestOf } from "@repo/extensions/manifest";
import { runtimeFiles } from "@repo/extensions/runtime-files";

import { fileOf, install, runIn, write } from "./check-files";

const PLATFORM = resolve(import.meta.dirname, "../../..");
const FIXTURES = resolve(import.meta.dirname, "../fixtures/sharing");

/** The files of the extensions of the sharing check: as an author has them, by extension. */
const SHARING = {
  mail: {
    "public.ts": "public.ts",
    "src/send.ts": "send.ts",
    "src/postage.service.ts": "postage.service.ts",
  },
  notes: { "src/notes.route.ts": "notes.route.ts" },
  digest: {
    "src/digest.route.ts": "digest.route.ts",
    "src/postage.answer.ts": "postage.answer.ts",
  },
};

/**
 * Extensions that use what another shares (ADR 0109): one does without Mail, then has it, beside
 * one that needs it, and asks for and answers the service it brings (ADR 0110). What the tool writes to link them passes the check of the project, and runs.
 */
export function checkSharing(project: string) {
  console.log("\nThe same API, with extensions that share functions.");
  const sdkFiles = runtimeFiles(join(PLATFORM, "packages/extension-sdk"));
  const inputOf = (name: keyof typeof SHARING) => {
    const files = Object.fromEntries(
      Object.entries(SHARING[name]).map(([path, file]) => [
        path,
        readFileSync(join(FIXTURES, name, file), "utf8"),
      ]),
    );
    const definition = { id: `ada/${name}`, version: "1.0.0", targets: ["nestjs"] };
    const { plans, problems } = buildPlans(definition, files);
    const plan = plans[0]?.plan;
    if (plan === undefined || problems.length > 0) throw new Error(problems.join(", "));
    return {
      extension: extensionSchema.parse(
        manifestOf(definition, files, plans, {}, { "ada/mail": "1.0.0" }),
      ),
      plan,
      settings: {},
      allow: ["ada--mail.postage"],
      apps: [{ folder: "api", kind: "nestjs" }],
      source: { repository: "ada/extensions", folder: name, commit: "0".repeat(40) },
      extensionFile: (path: string) => files[path],
      projectFile: fileOf(project),
      sdkFiles,
    };
  };
  const apply = (result: Parameters<typeof write>[1]) => {
    write(project, result);
    install(project);
  };
  const test = join(project, "apps/api/src/sharing.test.ts");
  const checkWith = (file: string) => {
    cpSync(join(FIXTURES, file), test);
    runIn(project, "pnpm turbo run lint typecheck test build");
  };
  apply(planInstall(inputOf("notes")));
  checkWith("alone.test.ts");
  apply(planInstallSet([inputOf("mail"), inputOf("digest")]));
  checkWith("sharing.test.ts");
  for (const slug of ["ada--digest", "ada--mail"]) {
    apply(planRemove({ slug, deleteTables: false, projectFile: fileOf(project), sdkFiles }));
  }
  checkWith("alone.test.ts");
}
