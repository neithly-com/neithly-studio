import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { CELL, HEAD } from "#src/components/calls/call-table";
import { QueryState, StaleNotice } from "#src/components/load-state";
import { STATUS_TEXT } from "#src/components/status";
import { Time } from "#src/components/time";
import { sentenceLink } from "#src/components/ui/text-link";
import { applicationLink, type EnvironmentPlace } from "#src/lib/links";
import { isRefused, type Recent, useCallProblems } from "#src/lib/runs/calls";
import { cn } from "#src/lib/utils";

/**
 * The tab « Runs » of a workflow that runs in the request (ADR 0074): it leaves no run, so the tab
 * lists its last calls that were refused or failed, with their cause and the lines of the log of
 * each. The input of a call is never kept: it may hold personal data.
 */
export function CallProblems({
  place,
  slug,
  name,
  route,
  recent,
  application,
}: {
  place: EnvironmentPlace;
  slug: string;
  name: string;
  /** What calls it: `POST /auth/login`. */
  route: string | undefined;
  /** Its calls of the last hours, once they are read. */
  recent: (Recent & { hours: number }) | null;
  /** The slug of the application whose log holds its requests. */
  application: string | undefined;
}) {
  const { t } = useTranslation(["workflow", "common"]);
  const problems = useCallProblems(place, slug, true);
  const calls = recent?.calls;
  return (
    <section aria-labelledby="calls" className="flex flex-col gap-3">
      <h2 id="calls" className="sr-only">
        {t("calls.title")}
      </h2>
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{name}</span>
        {route !== undefined && ` · ${route}`}
        {recent && calls && (
          <>
            {" · "}
            {t(calls.refused > 0 ? "calls.countedWithRefusals" : "calls.counted", {
              calls: t("common:counts.call", { count: calls.total }),
              failures: t("calls.failures", { count: calls.failed }),
              refusals: t("calls.refusals", { count: calls.refused }),
              hours: recent.hours,
            })}
          </>
        )}
      </p>
      <QueryState query={problems} loading={t("calls.loading")}>
        {(data) => (
          <>
            <StaleNotice query={problems}>{t("calls.stale")}</StaleNotice>
            {data.problems.length === 0 ? (
              <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                {t("calls.none")}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table aria-labelledby="calls" className="w-full text-sm">
                  <thead className="border-b">
                    <tr>
                      <th scope="col" className={HEAD}>
                        {t("calls.columns.outcome")}
                      </th>
                      <th scope="col" className={HEAD}>
                        {t("calls.columns.when")}
                      </th>
                      <th scope="col" className={HEAD}>
                        {t("calls.columns.code")}
                      </th>
                      <th scope="col" className={HEAD}>
                        {t("calls.columns.cause")}
                      </th>
                      <th scope="col" className={HEAD}>
                        {t("calls.columns.trace")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="[&>tr+tr]:border-t">
                    {data.problems.map((problem) => {
                      const refused = isRefused(problem.status);
                      return (
                        <tr key={problem.id}>
                          <td
                            className={cn(CELL, refused ? STATUS_TEXT.waiting : STATUS_TEXT.failed)}
                          >
                            {t(refused ? "calls.refused" : "calls.failed")}
                          </td>
                          <td className={cn(CELL, "whitespace-nowrap")}>
                            <Time value={problem.at} />
                          </td>
                          <td className={cn(CELL, "font-mono text-xs")}>{problem.status}</td>
                          <td className={cn(CELL, "min-w-56 font-mono text-xs wrap-anywhere")}>
                            {problem.message}
                          </td>
                          <td className={cn(CELL, "whitespace-nowrap")}>
                            {problem.traceId !== null && application !== undefined ? (
                              <Link
                                {...applicationLink(place, application, {
                                  tab: "monitoring",
                                  trace: problem.traceId,
                                })}
                                className={cn("hit-area", sentenceLink)}
                              >
                                {t("calls.seeLogs")}
                              </Link>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </QueryState>
      <p className="text-xs text-muted-foreground">{t("calls.kept")}</p>
    </section>
  );
}
