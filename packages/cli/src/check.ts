import {
  AdminReader,
  checkVariables,
  expectedVariables,
  EnvironmentError,
  type Transport,
  type VariablesCheck,
} from "@repo/environment-reader";
import { type EnvironmentProblem, servesFeature } from "@repo/schemas";

import type { Code } from "#src/code";

/** The unfinished runs of a version of a workflow that the code to deploy no longer has. */
export interface VersionAtRisk {
  workflow: string;
  version: number;
  unfinished: number;
}

/** What the running environment says of its versions, against those of the code. */
export type VersionsCheck =
  | {
      state: "checked";
      /** The application that told. */
      readBy: string;
      /** Runs already blocked, "version missing": no process alive keeps their version. */
      blocked: number;
      /** What the deployment would leave without code, or keeps so. */
      atRisk: VersionAtRisk[];
    }
  | { state: EnvironmentProblem; message: string };

export interface ApplicationCheck {
  slug: string;
  url: string;
  variables: VariablesCheck;
}

export interface EnvironmentCheck {
  environment: string;
  applications: ApplicationCheck[];
  versions: VersionsCheck;
  /** The exit code: 0 nothing breaks, 1 something would, 2 something could not be checked. */
  exitCode: 0 | 1 | 2;
}

export interface CheckInput {
  environment: string;
  /** The address of each application, by slug (neithly-studio.json). */
  applications: Record<string, string>;
  key: string;
  code: Code;
  transport: Transport;
}

/**
 * Compares the code to deploy with what runs in an environment (ADR 0044): the variables each
 * application expects and has no value for, and the unfinished runs on versions the code no longer
 * has. Reads only, and says names and counts: never a value.
 */
export async function checkEnvironment(input: CheckInput): Promise<EnvironmentCheck> {
  const admin = new AdminReader({ transport: input.transport });
  const applications: ApplicationCheck[] = [];
  for (const [slug, url] of Object.entries(input.applications)) {
    const names = expectedVariables({
      example: input.code.examples.get(slug) ?? "",
      lock: input.code.lock,
      slug,
      asksKey: input.code.keyed.has(slug),
    });
    applications.push({
      slug,
      url,
      variables: await checkVariables(admin, { url, key: input.key }, names),
    });
  }
  const versions = await checkVersions(admin, input);
  return {
    environment: input.environment,
    applications,
    versions,
    exitCode: exitCodeOf(applications, versions),
  };
}

/** The versions are read once: the applications of a project share their database. */
async function checkVersions(admin: AdminReader, input: CheckInput): Promise<VersionsCheck> {
  let failure: { state: EnvironmentProblem; message: string } | undefined;
  for (const [slug, url] of Object.entries(input.applications)) {
    try {
      const { meta, workflows } = await admin.workflows({ url, key: input.key });
      if (!servesFeature(meta, "versions.unfinished")) {
        failure ??= {
          state: "outdated",
          message: `${slug} serves revision ${meta.revision} of the admin API, without versions.unfinished: update its code`,
        };
        continue;
      }
      const atRisk: VersionAtRisk[] = [];
      let blocked = 0;
      for (const workflow of workflows) {
        blocked += workflow.runs.blocked ?? 0;
        for (const version of workflow.versions) {
          const unfinished = version.unfinished ?? 0;
          if (unfinished > 0 && !input.code.versions.has(`${workflow.slug}@${version.version}`)) {
            atRisk.push({ workflow: workflow.slug, version: version.version, unfinished });
          }
        }
      }
      return { state: "checked", readBy: slug, blocked, atRisk };
    } catch (error) {
      if (!(error instanceof EnvironmentError)) throw error;
      failure ??= { state: error.problem, message: error.message };
    }
  }
  return (
    failure ?? {
      state: "failed",
      message: "No application of this environment has an address in neithly-studio.json",
    }
  );
}

function exitCodeOf(applications: ApplicationCheck[], versions: VersionsCheck): 0 | 1 | 2 {
  const breaks =
    applications.some(
      (application) =>
        application.variables.state === "checked" && application.variables.missing.length > 0,
    ) ||
    (versions.state === "checked" && versions.atRisk.length > 0);
  if (breaks) return 1;
  const unread =
    applications.some((application) => application.variables.state !== "checked") ||
    versions.state !== "checked";
  return unread ? 2 : 0;
}
