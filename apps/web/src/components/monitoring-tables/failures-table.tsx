import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import type { AdminCalls, AdminRunStats } from "#src/api/generated/api.schemas";
import { countsRefusals } from "#src/components/overview/run-charts";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { textLink } from "#src/components/ui/text-link";
import { formatCount, perLanguage } from "#src/lib/format";
import { type EnvironmentPlace, runsLink, workflowLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

const percents = perLanguage(
  (language) => new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 }),
);

/**
 * Each workflow that ran in the last 24 hours: its runs, its failures and their share of the runs
 * that ended, the most failed first; a failure count leads to those runs, or to the page of the
 * workflow that says why its calls failed. What a route refused is told apart, and is in neither
 * side of the share. Counted by when the runs started, as the list of the runs filters them. On the
 * common table base, inside the card of its panel (`--table-bg`).
 */
export function FailuresByWorkflow({
  place,
  data,
  calls,
  from,
}: {
  place: EnvironmentPlace;
  data: AdminRunStats;
  /** Which workflows are called in the request, from revision 25. */
  calls: AdminCalls | undefined;
  /** The start of the window the runs were counted in. */
  from: string;
}) {
  const { t } = useTranslation(["monitoring", "common"]);
  const sum = (values: number[]) => values.reduce((total, n) => total + n, 0);
  const refusals = countsRefusals(data);
  // Their failures are calls, which the list of the runs does not hold.
  const called = new Set(
    calls?.workflows.filter((item) => item.failed > 0).map((item) => item.slug),
  );
  const rows = data.workflows
    .map((workflow) => {
      const completed = sum(workflow.completed);
      const failed = sum(workflow.failed);
      const cancelled = sum(workflow.cancelled);
      const refused = sum(workflow.refused ?? []);
      const ended = completed + failed + cancelled;
      const launched = ended + refused + sum(workflow.unfinished);
      return { slug: workflow.slug, launched, refused, failed, ended };
    })
    .filter((row) => row.launched > 0)
    .toSorted((a, b) => b.failed - a.failed || b.launched - a.launched);
  if (rows.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">{t("failures.noRun")}</p>;
  }
  return (
    <div className="px-4 py-3 [--table-bg:var(--card)]">
      <TableFrame label={t("failures.table")} room="content" firstWidth="12rem">
        <thead>
          <tr>
            <HeadCell frozen>{t("common:words.workflow")}</HeadCell>
            <HeadCell width="6rem" className="text-right">
              {t("failures.launched")}
            </HeadCell>
            {refusals && (
              <HeadCell width="6rem" className="text-right">
                {t("failures.refused")}
              </HeadCell>
            )}
            <HeadCell width="6rem" className="text-right">
              {t("failures.failed")}
            </HeadCell>
            <HeadCell width="7rem" className="text-right">
              {t("failures.rate")}
            </HeadCell>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.slug} className="align-baseline">
              <RowHead className="font-mono text-[0.8rem]">{row.slug}</RowHead>
              <Cell className="text-right tabular-nums">{formatCount(row.launched)}</Cell>
              {refusals && (
                <Cell className="text-right tabular-nums">
                  {row.refused === 0 ? (
                    <span className="text-muted-foreground">0</span>
                  ) : (
                    <Link
                      {...workflowLink(place, row.slug, "runs")}
                      aria-label={t("failures.refusedOf", {
                        count: row.refused,
                        workflow: row.slug,
                      })}
                      className={cn("hit-area", textLink, "font-medium text-status-waiting")}
                    >
                      {formatCount(row.refused)}
                    </Link>
                  )}
                </Cell>
              )}
              <Cell className="text-right tabular-nums">
                {row.failed === 0 ? (
                  <span className="text-muted-foreground">0</span>
                ) : (
                  <Link
                    {...(called.has(row.slug)
                      ? workflowLink(place, row.slug, "runs")
                      : runsLink(place, { workflow: row.slug, status: "failed", since: from }))}
                    aria-label={t("failures.of", { count: row.failed, workflow: row.slug })}
                    className={cn("hit-area", textLink, "font-medium text-status-failed")}
                  >
                    {formatCount(row.failed)}
                  </Link>
                )}
              </Cell>
              <Cell className="text-right tabular-nums">
                {/* Of the runs that ended: one still running has not failed yet. */}
                {row.ended === 0 ? "—" : percents().format(row.failed / row.ended)}
              </Cell>
            </tr>
          ))}
        </tbody>
      </TableFrame>
    </div>
  );
}
