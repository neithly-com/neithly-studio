import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { AdminCalls } from "#src/api/generated/api.schemas";
import { CELL, HEAD, NUMBER } from "#src/components/calls/call-table";
import { ListHead } from "#src/components/list-head";
import { Loading, QueryState, StaleNotice } from "#src/components/load-state";
import { STATUS_TEXT } from "#src/components/status";
import { Time } from "#src/components/time";
import { Segmented } from "#src/components/ui/segmented";
import { textLink } from "#src/components/ui/text-link";
import { formatCount } from "#src/lib/format";
import { type EnvironmentPlace, workflowLink } from "#src/lib/links";
import { isRefused, type useCalls } from "#src/lib/runs/calls";
import { cn } from "#src/lib/utils";

/** What the page of the runs shows: the runs, or the calls of the routes. */
export type RunsPart = "runs" | "calls";

/** The two parts of the page of the runs, each with how many the last hours counted. */
export function RunsParts({
  part,
  runs,
  calls,
  onPart,
}: {
  part: RunsPart;
  runs: number;
  calls: number;
  onPart: (part: RunsPart) => void;
}) {
  const { t } = useTranslation(["runs", "common"]);
  return (
    <Segmented
      label={t("parts.label")}
      value={part}
      options={[
        { value: "runs", label: t("parts.runs", { total: formatCount(runs) }) },
        { value: "calls", label: t("parts.calls", { total: formatCount(calls) }) },
      ]}
      onChange={onPart}
    />
  );
}

/**
 * The calls of the routes that answer in the request (ADR 0070), by workflow: they leave no run, so
 * the list of the runs does not hold them. Those that went wrong the most first; each leads to the
 * page of its workflow, which says why.
 */
export function RouteCalls({
  place,
  calls,
  names,
  parts,
}: {
  place: EnvironmentPlace;
  calls: ReturnType<typeof useCalls>;
  /** The name of each workflow by its slug, once they are read. */
  names: Map<string, string>;
  parts: ReactNode;
}) {
  const { t } = useTranslation(["runs", "common"]);
  return (
    <>
      {parts}
      <ListHead title={t("common:nav.runs")} />
      <p className="max-w-prose text-sm text-muted-foreground">
        {t("calls.why", { hours: calls.data?.hours ?? 24 })}
      </p>
      <QueryState query={calls} loading={t("calls.loading")}>
        {(data) => (
          <>
            <StaleNotice query={calls}>{t("calls.stale")}</StaleNotice>
            {calls.isPlaceholderData ? (
              <Loading>{t("calls.loading")}</Loading>
            ) : data.workflows.length === 0 ? (
              <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                {t("calls.none", { hours: data.hours })}
              </p>
            ) : (
              <CallsTable place={place} data={data} names={names} />
            )}
          </>
        )}
      </QueryState>
    </>
  );
}

function CallsTable({
  place,
  data,
  names,
}: {
  place: EnvironmentPlace;
  data: AdminCalls;
  names: Map<string, string>;
}) {
  const { t } = useTranslation(["runs", "common"]);
  const rows = data.workflows
    .map((row) => ({
      ...row,
      name: names.get(row.slug) ?? row.slug,
      total: row.completed + row.refused + row.failed,
    }))
    .toSorted(
      (a, b) => b.failed - a.failed || b.refused - a.refused || a.name.localeCompare(b.name),
    );
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table aria-label={t("calls.title")} className="w-full text-sm">
        <thead className="border-b">
          <tr>
            <th scope="col" className={HEAD}>
              {t("common:words.workflow")}
            </th>
            <th scope="col" className={cn(HEAD, "text-right")}>
              {t("calls.columns.total")}
            </th>
            <th scope="col" className={cn(HEAD, "text-right")}>
              {t("calls.columns.completed")}
            </th>
            <th scope="col" className={cn(HEAD, "text-right")}>
              {t("calls.columns.refused")}
            </th>
            <th scope="col" className={cn(HEAD, "text-right")}>
              {t("calls.columns.failed")}
            </th>
            <th scope="col" className={HEAD}>
              {t("calls.columns.lastProblem")}
            </th>
          </tr>
        </thead>
        <tbody className="[&>tr+tr]:border-t">
          {rows.map((row) => (
            <tr key={row.slug} className="hover:bg-row-hover">
              <th scope="row" className={cn(CELL, "min-w-40 font-normal")}>
                <Link
                  {...workflowLink(place, row.slug, "runs")}
                  className={cn("hit-area", textLink)}
                >
                  {row.name}
                </Link>
              </th>
              <td className={NUMBER}>{formatCount(row.total)}</td>
              <Count value={row.completed} tone={STATUS_TEXT.completed} />
              <Count value={row.refused} tone={STATUS_TEXT.waiting} />
              <Count value={row.failed} tone={STATUS_TEXT.failed} />
              <td className={cn(CELL, "whitespace-nowrap")}>
                {row.lastProblem ? (
                  <>
                    <span
                      className={cn(
                        "font-mono",
                        isRefused(row.lastProblem.status)
                          ? STATUS_TEXT.waiting
                          : STATUS_TEXT.failed,
                      )}
                    >
                      {row.lastProblem.status}
                    </span>
                    {" · "}
                    <Time value={row.lastProblem.at} />
                  </>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A count in its colour, muted at zero. */
function Count({ value, tone }: { value: number; tone: string }) {
  return (
    <td className={cn(NUMBER, value === 0 ? "text-muted-foreground" : tone)}>
      {formatCount(value)}
    </td>
  );
}
