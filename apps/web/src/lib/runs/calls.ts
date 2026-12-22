import { useListEnvironmentCallProblems, useListEnvironmentCalls } from "#src/api/generated/api";
import type { AdminCalls } from "#src/api/generated/api.schemas";
import { i18n } from "#src/i18n/i18n";
import { type EnvironmentPlace, runsLink, workflowLink } from "#src/lib/links";
import { environmentQuery } from "#src/lib/polling";
import { retryUnlessEnvironment } from "#src/lib/runs/runs";

/**
 * The revision of the admin API that counts the calls of the routes which answer in the request
 * (ADR 0070): the refused ones apart from the failed ones, with why. Before it, a page counts the
 * runs alone, as it always did.
 */
export const CALLS_REVISION = 25;

/** What ran in the last hours: the runs, and the calls of the routes once the app counts them. */
export interface Recent {
  runs: number;
  failed: number;
  calls?: { total: number; refused: number; failed: number } | undefined;
}

// One count everywhere: every screen says these, never `recent.failed` alone, which leaves out the
// calls that the charts beside it draw.

/** What failed, runs and calls: a refusal (4xx) is the answer the code chose, not a failure. */
export const failuresOf = (recent: Recent | null | undefined) =>
  (recent?.failed ?? 0) + (recent?.calls?.failed ?? 0);

/** What started: the runs, and the calls. */
export const startedOf = (recent: Recent | null | undefined) =>
  (recent?.runs ?? 0) + (recent?.calls?.total ?? 0);

/** « 3 runs · 48 appels »: what a count adds up. */
export const runsAndCalls = (runs: number, calls: number) =>
  i18n.t("common:runsAndCalls", {
    runs: i18n.t("common:counts.run", { count: runs }),
    calls: i18n.t("common:counts.call", { count: calls }),
  });

/** Whether a call was refused, by the status it answered; it failed otherwise. */
export const isRefused = (status: number) => status < 500;

/** The calls of the last hours of an environment by workflow; nothing asked of an older app. */
export function useCalls(
  place: Pick<EnvironmentPlace, "projectId" | "environmentId">,
  revision: number | undefined,
) {
  return useListEnvironmentCalls(place.projectId, place.environmentId, {
    query: { ...environmentQuery, enabled: revision !== undefined && revision >= CALLS_REVISION },
  });
}

/** Why the last calls of a workflow were refused or failed. */
export function useCallProblems(place: EnvironmentPlace, workflow: string, enabled: boolean) {
  return useListEnvironmentCallProblems(
    place.projectId,
    place.environmentId,
    { workflow },
    { query: { ...environmentQuery, retry: retryUnlessEnvironment, enabled } },
  );
}

/**
 * What a workflow did in the last hours, its calls with its runs. `null` when neither is counted. A
 * workflow that runs in the request and was not called has calls, none; a durable one has none to
 * say.
 */
export function recentOf(
  slug: string,
  runs: { hours: number; runs: number; failed: number } | null | undefined,
  calls: AdminCalls | undefined,
  inRequest = false,
): (Recent & { hours: number }) | null {
  const called = calls?.workflows.find((workflow) => workflow.slug === slug);
  if (!calls || (!called && !inRequest)) {
    return runs ? { hours: runs.hours, runs: runs.runs, failed: runs.failed } : null;
  }
  return {
    hours: runs?.hours ?? calls.hours,
    runs: runs?.runs ?? 0,
    failed: runs?.failed ?? 0,
    calls: {
      total: called ? called.completed + called.refused + called.failed : 0,
      refused: called?.refused ?? 0,
      failed: called?.failed ?? 0,
    },
  };
}

/** The later of two dates, either of them unknown. */
export function latest(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) {
    return a ?? b;
  }
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

/**
 * Where the failures of an environment are: its failed runs, or the calls of its routes when only
 * calls failed, which the list of the runs cannot show.
 */
export const failuresLink = (place: EnvironmentPlace, recent: Recent | null | undefined) =>
  onlyCallsFailed(recent)
    ? runsLink(place, { tab: "calls" })
    : runsLink(place, { status: "failed" });

/** The same for one workflow: its page says why its calls failed. */
export const workflowFailuresLink = (
  place: EnvironmentPlace,
  workflow: string,
  recent: Recent | null | undefined,
) =>
  onlyCallsFailed(recent)
    ? workflowLink(place, workflow, "runs")
    : runsLink(place, { workflow, status: "failed" });

const onlyCallsFailed = (recent: Recent | null | undefined) =>
  recent?.failed === 0 && (recent.calls?.failed ?? 0) > 0;
