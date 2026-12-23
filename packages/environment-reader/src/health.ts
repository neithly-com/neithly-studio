import type {
  AdminCalls,
  AdminEngine,
  AdminMeta,
  AdminWorkflows,
  ApplicationHealth,
  EnvironmentHealth,
  EnvironmentProblem,
  RunStatus,
} from "@repo/schemas";

import { stateOf } from "./environment-state";

/** The statuses of a run that is not finished. */
const ACTIVE: readonly RunStatus[] = [
  "pending",
  "running",
  "sleeping",
  "waiting",
  "paused",
  "blocked",
];

type Workflow = AdminWorkflows["workflows"][number];

/** What the platform found of one application of the environment. */
export interface ApplicationReading {
  applicationId: string;
  state: "up" | EnvironmentProblem;
  message?: string;
  self: string | null;
  revision: number | null;
  /** The features an API that answered lists in its meta (ADR 0032). */
  features?: string[];
  /** The commit an API runs, where its meta says it (revision 11). */
  commit?: string;
  /** How many processes of its app run, where its API lists them (revision 12). */
  instances?: number;
  http: { status: number } | null;
  /**
   * The workflows its description says it runs, live or kept: those it runs durably, and those it
   * runs in a request. None when it gave no description.
   */
  claims: { durable: string[]; inRequest: string[] } | null;
}

/** What the reader of the environment read of its runs, or why none could. */
export type RunsReading =
  | {
      state: "up";
      applicationId: string;
      meta: AdminMeta;
      active: boolean;
      workflows: Workflow[];
      engine: AdminEngine | null;
      /** The calls run in the request (revision 25); none when the API does not count them. */
      calls: AdminCalls | null;
    }
  | { state: "unread"; message: string }
  | { state: "none" };

/** The latest of instants written in ISO, or null. */
function latest(instants: (string | null | undefined)[]) {
  let best: string | null = null;
  for (const instant of instants) {
    if (instant && (best === null || Date.parse(instant) > Date.parse(best))) {
      best = instant;
    }
  }
  return best;
}

/** What the calls of some workflows sum to; nothing to add when the API does not count them. */
function callsOf(calls: AdminCalls | null, mine: (slug: string) => boolean) {
  if (!calls) {
    return {};
  }
  const total = { total: 0, refused: 0, failed: 0 };
  for (const { slug, completed, refused, failed } of calls.workflows) {
    if (mine(slug)) {
      total.total += completed + refused + failed;
      total.refused += refused;
      total.failed += failed;
    }
  }
  return { calls: total };
}

/** What `recent` sums to over workflows, if each of them tells it. */
function recentOf(workflows: Workflow[]) {
  if (!workflows.every((workflow) => workflow.recent)) {
    return null;
  }
  return {
    hours: workflows[0]?.recent?.hours ?? 24,
    runs: workflows.reduce((sum, workflow) => sum + (workflow.recent?.runs ?? 0), 0),
    failed: workflows.reduce((sum, workflow) => sum + (workflow.recent?.failed ?? 0), 0),
  };
}

/**
 * The health of an environment as the sum of its applications: the runs are read once, by one API
 * of the shared database, then split between the applications by the workflows each one says it
 * runs. A workflow two of them claim counts for the first declared; one none claims (removed, but
 * with runs, or of an app before revision 2) is told apart; an app that claims a durable workflow
 * the database does not know reads another database, and its figures are not told.
 */
export function healthOf(
  checkedAt: Date,
  applications: ApplicationReading[],
  runs: RunsReading,
): EnvironmentHealth {
  const notices: EnvironmentHealth["notices"] = [];
  const owner = new Map<string, string>();
  for (const application of applications) {
    for (const slug of [
      ...(application.claims?.durable ?? []),
      ...(application.claims?.inRequest ?? []),
    ]) {
      const first = owner.get(slug);
      if (first === undefined) {
        owner.set(slug, application.applicationId);
      } else if (first !== application.applicationId) {
        const notice = notices.find(
          (item) => item.kind === "claimedTwice" && item.slug === slug,
        ) as Extract<EnvironmentHealth["notices"][number], { kind: "claimedTwice" }> | undefined;
        if (notice) {
          notice.applications.push(application.applicationId);
        } else {
          notices.push({
            kind: "claimedTwice",
            slug,
            applications: [first, application.applicationId],
          });
        }
      }
    }
  }

  const known = new Set(runs.state === "up" ? runs.workflows.map((workflow) => workflow.slug) : []);
  const overdueOf = new Map(
    (runs.state === "up" ? (runs.engine?.overdue.workflows ?? []) : []).map((item) => [
      item.slug,
      item.runs,
    ]),
  );
  const calls = runs.state === "up" ? runs.calls : null;
  /** When the calls of some workflows last failed, those that did. */
  const callsFailedAt = (mine: (slug: string) => boolean) =>
    (calls?.workflows ?? []).filter(({ slug }) => mine(slug)).map((item) => item.lastFailedAt);
  const healths: ApplicationHealth[] = applications.map((application) => {
    let figures: ApplicationHealth["figures"] = null;
    if (runs.state === "up" && application.claims) {
      const elsewhere = application.claims.durable.some((slug) => !known.has(slug));
      if (elsewhere) {
        notices.push({ kind: "notInDatabase", applicationId: application.applicationId });
      } else {
        const isMine = (slug: string) => owner.get(slug) === application.applicationId;
        const mine = runs.workflows.filter((workflow) => isMine(workflow.slug));
        const recent = recentOf(mine);
        figures = {
          active: mine.reduce(
            (sum, workflow) =>
              sum + ACTIVE.reduce((count, status) => count + (workflow.runs[status] ?? 0), 0),
            0,
          ),
          recent: recent && { ...recent, ...callsOf(calls, isMine) },
          lastFailedAt: latest([
            ...mine.map((workflow) => workflow.lastFailedAt),
            ...callsFailedAt(isMine),
          ]),
          overdue: runs.engine?.overdue.workflows
            ? mine.reduce((sum, workflow) => sum + (overdueOf.get(workflow.slug) ?? 0), 0)
            : null,
        };
      }
    }
    return {
      applicationId: application.applicationId,
      state: application.state,
      ...(application.message === undefined ? {} : { message: application.message }),
      self: application.self,
      revision: application.revision,
      ...(application.features === undefined ? {} : { features: application.features }),
      ...(application.commit === undefined ? {} : { commit: application.commit }),
      ...(application.instances === undefined ? {} : { instances: application.instances }),
      http: application.http,
      figures,
    };
  });

  let environment: EnvironmentHealth["environment"];
  if (runs.state === "up") {
    const total = stateOf(runs);
    const unattributed = runs.workflows.filter((workflow) => !owner.has(workflow.slug));
    const engine = runs.engine;
    environment = {
      state: "up",
      reader: runs.applicationId,
      revision: runs.meta.revision,
      runs: total.state === "up" ? total.runs : {},
      counts: total.state === "up" ? total.counts : "all",
      recent:
        total.state === "up" && total.recent
          ? {
              hours: total.recent.hours,
              runs: total.recent.runs,
              failed: total.recent.failed,
              ...callsOf(calls, () => true),
            }
          : null,
      workflows: runs.workflows.length,
      lastFailedAt: latest([
        ...runs.workflows.map((workflow) => workflow.lastFailedAt),
        ...callsFailedAt(() => true),
      ]),
      overdue: engine
        ? {
            runs: engine.overdue.runs,
            oldest: engine.overdue.oldest,
            workflows: engine.overdue.workflows ?? null,
          }
        : null,
      outbox: engine ? engine.outbox : null,
      unattributed: {
        workflows: unattributed.map((workflow) => workflow.slug),
        recent: {
          runs: unattributed.reduce((sum, workflow) => sum + (workflow.recent?.runs ?? 0), 0),
          failed: unattributed.reduce((sum, workflow) => sum + (workflow.recent?.failed ?? 0), 0),
          ...callsOf(calls, (slug) => !owner.has(slug)),
        },
      },
    };
  } else {
    environment = runs;
  }
  return { checkedAt: checkedAt.toISOString(), applications: healths, environment, notices };
}
