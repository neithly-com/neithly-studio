import type { PlanOperation } from "./plan";
import {
  bringsService,
  broughtName,
  serviceFileProblems,
  serviceLabel,
  serviceName,
} from "./service-files";
import { answeredService, broughtAsked, handsServiceOn } from "./service-keys";
import { sdkImportProblem, servicesAsked } from "./services";
import { PUBLIC_FILE } from "./sharing/imports";

/**
 * What the files of the extension `id` say of the services of a project, as operations of its plan:
 * those it brings (ADR 0110), then those it asks for, then those it answers (ADR 0104). What is
 * wrong is added to `problems`.
 */
export function serviceOperations(
  id: string,
  files: Readonly<Record<string, string>>,
  problems: string[],
): PlanOperation[] {
  const key = id.replace("/", "--");
  const code = Object.entries(files);
  for (const [file, text] of code) {
    const problem = sdkImportProblem(file, text);
    if (problem !== undefined) problems.push(problem);
    problems.push(...serviceFileProblems(file, text, files[PUBLIC_FILE]));
  }
  const operations: PlanOperation[] = [];
  const brought: string[] = [];
  for (const [file, text] of code) {
    const label = bringsService(file, text) ? serviceLabel(text) : undefined;
    if (!label) continue;
    operations.push({ op: "service", file, label });
    brought.push(broughtName(key, serviceName(file)));
  }
  const from = (each: string) => (each === key ? brought : []);
  for (const [file, text] of code) {
    if (handsServiceOn(file, text, key, from)) {
      problems.push(
        `${file}: it hands a service on; write import payment from "./payment.service" in each file that uses it`,
      );
    }
  }
  const asked = new Set(
    code.flatMap(([file, text]) => [
      ...servicesAsked(file, text),
      // Those of another extension are read as this one is installed: it is there to say them then.
      ...broughtAsked(file, text, key, from),
    ]),
  );
  for (const service of [...asked].sort()) operations.push({ op: "ask", service });
  for (const [file, text] of code) {
    if (!file.endsWith(".answer.ts")) continue;
    const service = answeredService(file, text, key);
    if (service === undefined) {
      problems.push(
        `${file}: no export default email.answer({ … }), of a service of the SDK or of an extension`,
      );
    } else operations.push({ op: "answer", service, file });
  }
  return operations;
}
