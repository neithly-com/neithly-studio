import { useTranslation } from "react-i18next";

import type { AdminMetrics } from "#src/api/generated/api.schemas";
import { Sparkline } from "#src/components/charts/sparkline";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Tooltip } from "#src/components/ui/tooltip";
import { formatCount, formatMs } from "#src/lib/format";
import { usePreference } from "#src/lib/preferences";
import { isConsolePath } from "#src/lib/runs/console-calls";
import { cn } from "#src/lib/utils";

/** A column left out where the panel is narrow. */
const WIDE = "hidden @2xl:table-cell";
/** The course of the requests, left out where the panel is narrower still. */
const CURVE = "hidden @xl:table-cell";
/** The titles of the columns, as the rows of the console sit. */
const HEAD = "text-xs font-medium";

const sum = (values: number[]) => values.reduce((total, n) => total + n, 0);

/**
 * Each route of the API as its code declares it, the busiest first: its requests with their
 * course over the window, its errors, its durations. The requests that matched no route after.
 * The table is on the common base, inset in its panel, whose ground it takes. A panel narrower than
 * its container queries leaves out the course and the two outer percentiles (`WIDE`, `CURVE`).
 */
export function Routes({ data }: { data: AdminMetrics }) {
  const { t } = useTranslation("monitoring");
  const { window } = data;
  const consoleCalls = usePreference((preferences) => preferences.consoleCalls);
  const shown = consoleCalls
    ? data.routes
    : data.routes.filter((route) => !isConsolePath(route.route));
  const rows = shown.map((route) => ({
    ...route,
    total: sum(route.requests),
    client: sum(route.clientErrors),
    server: sum(route.serverErrors),
  }));
  // One scale for the whole table: a quiet route does not rise as high as the busiest.
  const top = Math.max(0, ...shown.flatMap((route) => route.requests));
  const unmatched = sum(data.unmatched);
  return (
    <>
      {rows.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          {data.routes.length > 0
            ? t(`performance.onlyConsole.${window}`)
            : t(`performance.noRequest.${window}`)}
        </p>
      ) : (
        <div className="m-3 [--table-bg:var(--card)]">
          <TableFrame label={t("performance.routesTable")} room="content" firstWidth="18rem">
            <thead>
              <tr>
                <HeadCell frozen className={HEAD}>
                  {t("performance.route")}
                </HeadCell>
                <HeadCell className={cn(HEAD, "text-right")}>
                  {t("performance.requestsColumn")}
                </HeadCell>
                <HeadCell className={cn(HEAD, CURVE)}>{t(`window.buckets.${window}`)}</HeadCell>
                <HeadCell className={cn(HEAD, "text-right")}>
                  <Tooltip content={t("performance.clientErrors")}>
                    <abbr>4xx</abbr>
                  </Tooltip>
                </HeadCell>
                <HeadCell className={cn(HEAD, "text-right")}>
                  <Tooltip content={t("performance.serverErrors")}>
                    <abbr>5xx</abbr>
                  </Tooltip>
                </HeadCell>
                <HeadCell className={cn(HEAD, WIDE, "text-right")}>p50</HeadCell>
                <HeadCell className={cn(HEAD, "text-right")}>p95</HeadCell>
                <HeadCell className={cn(HEAD, WIDE, "text-right")}>p99</HeadCell>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const peak = Math.max(0, ...row.requests);
                return (
                  <tr key={`${row.method} ${row.route}`}>
                    <RowHead className="align-baseline font-mono text-[0.8rem]">
                      <span className="text-muted-foreground">{row.method}</span> {row.route}
                    </RowHead>
                    <Cell className="text-right align-baseline tabular-nums">
                      {formatCount(row.total)}
                    </Cell>
                    <Cell className={cn(CURVE, "py-1 align-middle")}>
                      <Sparkline
                        values={row.requests}
                        max={top}
                        tone="neutral"
                        label={t(`performance.requests.${window}`, {
                          count: row.total,
                          peak: formatCount(peak),
                        })}
                      />
                    </Cell>
                    <Cell className="text-right align-baseline tabular-nums">
                      {row.client === 0 ? (
                        <span className="text-muted-foreground">0</span>
                      ) : (
                        formatCount(row.client)
                      )}
                    </Cell>
                    <Cell className="text-right align-baseline tabular-nums">
                      {row.server === 0 ? (
                        <span className="text-muted-foreground">0</span>
                      ) : (
                        <span className="font-medium text-status-failed">
                          {formatCount(row.server)}
                        </span>
                      )}
                    </Cell>
                    {(["p50", "p95", "p99"] as const).map((key) => (
                      <Cell
                        key={key}
                        className={cn(
                          key !== "p95" && WIDE,
                          "text-right align-baseline whitespace-nowrap tabular-nums",
                        )}
                      >
                        {row.durations[key] === null ? "—" : formatMs(row.durations[key])}
                      </Cell>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </TableFrame>
        </div>
      )}
      {unmatched > 0 && (
        <p className="border-t px-4 py-3 text-sm text-muted-foreground">
          {t(`performance.unmatched.${window}`, { count: unmatched })}
        </p>
      )}
    </>
  );
}
