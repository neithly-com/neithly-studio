import {
  type EnvironmentProblem,
  type EnvironmentState,
  servesAdmin,
  servesFeature,
} from "@repo/schemas";

import type { EnvironmentHealth, Project } from "#src/api/generated/api.schemas";
import { i18n } from "#src/i18n/i18n";
import { fold } from "#src/lib/fold";
import { PROBLEM, type Tone } from "#src/lib/runs/runs";

// How an environment is doing, derived once from its last check: the sidebar, the home page, the
// project page and the overview all say it the same way.

/** What the check of an environment gives: its data and whether the last read failed. */
interface Check {
  data?: EnvironmentState | undefined;
  isError: boolean;
}

export const unverified = () => i18n.t("environments:health.unverified");

/**
 * What an environment deploys that the tool reaches through its admin API: its console reads these
 * alone. One not connected (ADR 0033) runs where the tool does not reach: it shows only in the
 * navigation bar and the settings, with its address.
 */
export function connectedDeployments<Deployment extends { connected: boolean }>(environment: {
  deployments: Deployment[];
}) {
  return environment.deployments.filter((deployment) => deployment.connected);
}

/**
 * Whether the platform reads the environment (Local is read by the browser) and keeps no key for
 * one of its APIs: nothing reads there until it has one. Dev's is the tool's to make, at a deploy;
 * another's is given in its settings.
 */
export function lacksKey(
  project: Pick<Project, "applications">,
  environment: Pick<Project["environments"][number], "readByBrowser" | "deployments">,
) {
  return (
    !environment.readByBrowser &&
    connectedDeployments(environment).some(
      (deployment) =>
        deployment.keySetAt === null &&
        project.applications.some(
          (application) => application.id === deployment.applicationId && servesAdmin(application),
        ),
    )
  );
}

/**
 * The problem of an API of an environment, in words. In Dev the key is the tool's: refused, the
 * application still runs with the one before, until its deploy starts it again; nobody has
 * another to give.
 */
export function problemSaid(
  problem: EnvironmentProblem,
  environment: Pick<Project["environments"][number], "name" | "deployedByTool"> | undefined,
) {
  return problem === "refused" && environment?.deployedByTool
    ? i18n.t("environments:health.keyOnItsWay", { name: environment.name })
    : PROBLEM[problem];
}

/**
 * Why an environment gives its pages nothing to read, the same four words everywhere: its deploy
 * under way, nothing answering, an answer the tool cannot read, or no application at all.
 */
export type Outage =
  | { kind: "deploying" | "none" }
  | {
      kind: "offline" | "unreadable";
      problem: EnvironmentProblem;
      message: string | undefined;
    };

export type OutageKind = Outage["kind"];

/** The problems of an application that does not answer at all; any other one answered. */
const SILENT: readonly EnvironmentProblem[] = ["unreachable", "blocked"];

export const outageKindOf = (problem: EnvironmentProblem): "offline" | "unreadable" =>
  SILENT.includes(problem) ? "offline" : "unreadable";

export const outageWord = (kind: OutageKind) => i18n.t(`environments:state.${kind}`);

/**
 * The outage of an environment, from its last check: none while one of its applications answers.
 * `deploying` when its deploy runs, which says more than what does not answer meanwhile.
 */
export function outageOf(
  health: EnvironmentHealth | undefined,
  deploying: boolean,
): Outage | undefined {
  if (!health || health.environment.state === "up") {
    return undefined;
  }
  const down = health.applications.filter((application) => application.state !== "up");
  // The console reads the APIs: a web page that answers (its HTTP status is said) hides nothing.
  const apis = health.applications.filter((application) => application.http === null);
  // Its runs may not read while an API answers: not an outage.
  if (health.environment.state === "unread" && apis.some((api) => api.state === "up")) {
    return undefined;
  }
  if (deploying) {
    return { kind: "deploying" };
  }
  // With no API, the web apps alone say whether something is there and answers.
  if (
    health.environment.state === "none" &&
    (health.applications.length === 0 || down.length < health.applications.length)
  ) {
    return { kind: "none" };
  }
  // One that answers says more than one that is silent: its cause can be mended.
  const first =
    down.find(
      (application) => outageKindOf(application.state as EnvironmentProblem) !== "offline",
    ) ?? down[0];
  const problem = (first?.state ?? "unreachable") as EnvironmentProblem;
  return {
    kind: outageKindOf(problem),
    problem,
    message:
      first?.message ??
      (health.environment.state === "unread" ? health.environment.message : undefined),
  };
}

/** Over the data of a page whose check of its environment could not be read again. */
export const staleHealth = () => i18n.t("environments:health.stale");

/**
 * The environment as the last check that answered found it, when up: what a page draws. A check
 * that fails after it keeps it on the page, said stale (`StaleNotice`).
 */
export function lastUpOf(health: EnvironmentHealth | undefined) {
  return health?.environment.state === "up" ? health.environment : undefined;
}

/**
 * The environment, when its last check found it up: what may be read of it now (its workflows,
 * its runs). A failed check keeps the data of the one before, which no longer holds.
 */
export function upOf(check: { data?: EnvironmentHealth | undefined; isError: boolean }) {
  return check.isError ? undefined : lastUpOf(check.data);
}

export interface Health {
  kind: "checking" | "unverified" | "problem" | "up";
  /** In a few words: « Joignable », « Clé refusée : … ». */
  text: string;
  /** In a word or two: « Clé refusée ». */
  short: string;
  tone: Tone;
}

export function healthOf(check: Check): Health {
  // A failed check says so, whatever the previous one said.
  if (check.isError) {
    return {
      kind: "unverified",
      text: unverified(),
      short: i18n.t("environments:overall.notChecked"),
      tone: "danger",
    };
  }
  if (!check.data) {
    return {
      kind: "checking",
      text: i18n.t("environments:overall.checkingNow"),
      short: i18n.t("environments:overall.checkingNow"),
      tone: "neutral",
    };
  }
  if (check.data.state !== "up") {
    const state = check.data.state;
    return {
      kind: "problem",
      text: PROBLEM[state],
      short: outageWord(outageKindOf(state)),
      tone: "danger",
    };
  }
  return {
    kind: "up",
    text: i18n.t("environments:health.up"),
    short: i18n.t("environments:health.up"),
    tone: "success",
  };
}

/**
 * An environment named like a production one is marked as such on every page of it (« prod »,
 * « Production 2 », « euProd »); not a « Préproduction », a « preprod » or a « non-prod », which
 * are named after it, nor a word that only holds « prod »: « Démo produit », « Reproduction »,
 * « product-api ».
 */
export function isProduction(name: string) {
  const plain = fold(name);
  return /(?<!(?:pre|non)[\s_-]?|\bre)prod(?!ui|uct(?!ion))/i.test(plain);
}

/**
 * The environment a project opens on when none was chosen: Dev, the one the tool deploys (ADR
 * 0020), else one named so, else the first.
 */
export function defaultEnvironmentOf(project: Pick<Project, "environments">) {
  return (
    project.environments.find((candidate) => candidate.deployedByTool) ??
    project.environments.find((candidate) => candidate.slug === "dev") ??
    project.environments[0]
  );
}

/**
 * Why an API that answers has no runs of its own, on its card and its page: the runs of the
 * environment do not read now, it claims workflows the database does not know, or it does not
 * describe its workflows. Only the last asks to regenerate, and only before revision 2: a project
 * just made answers before its runs read, and was asked to regenerate (first pass of the staging
 * test of 2026-12-13).
 */
export function uncountedOf(
  state: EnvironmentHealth["applications"][number],
  health: EnvironmentHealth,
  /** The code of the environment declares no workflow: nothing is down (H5, 23 Dec). */
  noWorkflow = false,
) {
  // An app that lists what it serves without runs (an API of another language, ADR 0032) runs no
  // workflow: nothing is missing, there is nothing to count.
  if (
    noWorkflow ||
    (state.features !== undefined && !servesFeature({ features: state.features }, "runs"))
  ) {
    return i18n.t("environments:uncounted.noRuns");
  }
  if (health.environment.state !== "up") {
    return i18n.t("environments:uncounted.notNow");
  }
  if (
    health.notices.some(
      (notice) => notice.kind === "notInDatabase" && notice.applicationId === state.applicationId,
    )
  ) {
    return i18n.t("environments:uncounted.notInDatabase");
  }
  if ((state.revision ?? 0) < 2) {
    return i18n.t("environments:uncounted.outdated");
  }
  return i18n.t("environments:uncounted.unread");
}
