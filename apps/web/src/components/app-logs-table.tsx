import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import type { AdminLogs } from "#src/api/generated/api.schemas";
import { CodeTokens } from "#src/components/code-text";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Summary } from "#src/components/ui/disclosure";
import { textLink } from "#src/components/ui/text-link";
import { Tooltip } from "#src/components/ui/tooltip";
import { formatCount, perLanguage, shortId } from "#src/lib/format";
import { type EnvironmentPlace, runLink } from "#src/lib/links";
import { absolute, type TimeZone } from "#src/lib/time";
import { cn } from "#src/lib/utils";

/** « 18:39:52.123 », the hour of a line, in the zone the viewer chose. */
const clocks = perLanguage((language) => ({
  local: new Intl.DateTimeFormat(language, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hourCycle: "h23",
  }),
  utc: new Intl.DateTimeFormat(language, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hourCycle: "h23",
    timeZone: "UTC",
  }),
}));

/** The colour of a level, beside its name: an error stands out, a detail recedes. */
const LEVEL_TONE: Record<string, string> = {
  fatal: "bg-status-failed/15 text-status-failed",
  error: "bg-status-failed/15 text-status-failed",
  warn: "bg-status-waiting/15 text-status-waiting",
  // 10 %, not 15: with 15 the label read at 4.47:1, under the 4.5:1 it needs, in light and dark.
  info: "bg-status-running/10 text-status-running",
  debug: "bg-muted text-muted-foreground",
  trace: "bg-muted text-muted-foreground",
};

function laidOut(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

/**
 * What a line of the access log (pino-http) says of its request, to read it without opening the
 * line: « GET /orders · 200 · 4 ms ». Undefined for any other line.
 */
export function requestOf(text: string): string | undefined {
  let line: unknown;
  try {
    line = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof line !== "object" || line === null) return undefined;
  const { req, res, responseTime } = line as {
    req?: { method?: unknown; url?: unknown };
    res?: { statusCode?: unknown };
    responseTime?: unknown;
  };
  if (typeof req?.method !== "string" || typeof req.url !== "string") return undefined;
  return [
    `${req.method} ${req.url}`,
    typeof res?.statusCode === "number" ? String(res.statusCode) : undefined,
    typeof responseTime === "number" ? `${formatCount(responseTime)} ms` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
}

/**
 * The lines of a log, in a table of the common base: the hour is the frozen column, as it is the one
 * value that is never the same twice, and the message takes the room that is left and wraps. Each
 * message opens on all its line. The frame is inset in its card, whose ground it takes.
 */
export function LogTable({
  lines,
  place,
  timeZone,
  onTrace,
  onRun,
}: {
  lines: AdminLogs["lines"];
  place: EnvironmentPlace;
  timeZone: TimeZone;
  onTrace: (traceId: string) => void;
  onRun: (runId: string) => void;
}) {
  const { t } = useTranslation("monitoring");
  return (
    <div className="m-3 [--table-bg:var(--card)]">
      <TableFrame label={t("logs.table")} room="content" firstWidth="7.5rem">
        <thead>
          <tr>
            <HeadCell frozen className="text-xs font-medium">
              {t("logs.time")}
            </HeadCell>
            <HeadCell width="6rem" className="text-xs font-medium">
              {t("logs.level")}
            </HeadCell>
            <HeadCell width="16rem" className="text-xs font-medium">
              {t("logs.message")}
            </HeadCell>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const request = requestOf(line.text);
            return (
              <tr key={line.seq}>
                <RowHead className="align-baseline font-mono text-xs whitespace-nowrap">
                  {line.time === null || Number.isNaN(Date.parse(line.time)) ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <Tooltip content={absolute(line.time, timeZone, { milliseconds: true })}>
                      <time dateTime={line.time}>
                        {clocks()[timeZone === "utc" ? "utc" : "local"].format(
                          Date.parse(line.time),
                        )}
                      </time>
                    </Tooltip>
                  )}
                </RowHead>
                <Cell className="align-baseline font-mono text-xs uppercase">
                  <span
                    className={cn(
                      "rounded-sm px-1.5 py-0.5",
                      LEVEL_TONE[line.level ?? ""] ?? "text-muted-foreground",
                    )}
                  >
                    {line.level ?? "—"}
                  </span>
                </Cell>
                <Cell className="align-baseline">
                  <details className="group">
                    <Summary className="rounded-sm">
                      <span className="min-w-0 wrap-anywhere">
                        {line.message ?? line.text}
                        {request !== undefined && (
                          <span className="ml-2 font-mono text-xs text-muted-foreground">
                            {request}
                          </span>
                        )}
                        {line.truncated && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            {t("logs.truncated")}
                          </span>
                        )}
                      </span>
                    </Summary>
                    <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-muted/50 p-2 font-mono text-xs whitespace-pre-wrap">
                      <CodeTokens code={laidOut(line.text)} language="json" />
                    </pre>
                  </details>
                  {(line.traceId !== null || line.runId !== null) && (
                    <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                      {line.traceId !== null && (
                        <Tooltip content={t("logs.onlyRequest")}>
                          <button
                            type="button"
                            onClick={() => onTrace(line.traceId!)}
                            className={cn("hit-area", textLink)}
                          >
                            {t("logs.request", { id: shortId(line.traceId) })}
                          </button>
                        </Tooltip>
                      )}
                      {line.runId !== null && (
                        <>
                          <Link
                            {...runLink({ ...place, runId: line.runId })}
                            className={cn("hit-area", textLink)}
                          >
                            {t("logs.run", { id: shortId(line.runId) })}
                          </Link>
                          <button
                            type="button"
                            onClick={() => onRun(line.runId!)}
                            className={cn("hit-area", textLink)}
                            aria-label={t("logs.onlyRun", { id: shortId(line.runId) })}
                          >
                            {t("logs.itsLines")}
                          </button>
                        </>
                      )}
                    </span>
                  )}
                </Cell>
              </tr>
            );
          })}
        </tbody>
      </TableFrame>
    </div>
  );
}
