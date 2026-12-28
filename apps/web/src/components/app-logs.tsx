import { MAX_LOG_LINES } from "@repo/schemas";
import { keepPreviousData } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { useReadApplicationLogs } from "#src/api/generated/api";
import type { AdminLogs, ReadApplicationLogsLevel } from "#src/api/generated/api.schemas";
import { LogTable } from "#src/components/app-logs-table";
import { measures, NotMeasured } from "#src/components/app-performance";
import { ConsoleCallsToggle } from "#src/components/calls/console-calls";
import { SearchField } from "#src/components/list-head";
import { StaleNotice } from "#src/components/load-state";
import { PanelQuery } from "#src/components/panel";
import { LiveToggle } from "#src/components/runs/live-toggle";
import { IconButton } from "#src/components/ui/icon-button";
import { Select } from "#src/components/ui/select";
import { formatCount, formatTenths, shortId } from "#src/lib/format";
import { type EnvironmentPlace } from "#src/lib/links";
import { usePreference } from "#src/lib/preferences";
import { isConsoleLine } from "#src/lib/runs/console-calls";
import { retryUnlessEnvironment } from "#src/lib/runs/runs";
import { useDebounced } from "#src/lib/ui/debounced";

/** The lines shown: the last ones that the filters keep, of all those the API keeps. */
const SHOWN = 200;
/** The wait after a key before the search starts: one read for a word typed, not one a letter. */
const DEBOUNCE_MS = 300;

/** The levels of pino, as the filter offers them: each keeps its level and those above. */
const LEVELS = [
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
] as const satisfies ReadApplicationLogsLevel[];

/** The size the API keeps, in megabytes as it counts them. */
const MEGABYTE = 1_048_576;

/**
 * The end of the log of an API (revision 9): its last lines, the newest first, read again at the
 * pace of the live mode; filtered by the API itself, by level, by words, by request (its trace)
 * or by run. A line opens on all it wrote. Keyed by the API in its parent: its filters are not
 * kept for another API.
 */
export function Logs({
  place,
  applicationId,
  trace,
}: {
  place: EnvironmentPlace;
  applicationId: string;
  /** The request it is filtered on at first, by its trace. */
  trace?: string | undefined;
}) {
  const { t } = useTranslation("monitoring");
  const [level, setLevel] = useState<ReadApplicationLogsLevel | "">("");
  const [typed, setTyped] = useState("");
  const words = useDebounced(typed.trim(), DEBOUNCE_MS);
  const [traceId, setTraceId] = useState(trace);
  const [runId, setRunId] = useState<string>();
  const pace = usePreference((preferences) => preferences.live);
  const consoleCalls = usePreference((preferences) => preferences.consoleCalls);
  // A request or a run chosen shows all its lines, those of the console included.
  const hides = !consoleCalls && traceId === undefined && runId === undefined;
  const [wide, setWide] = useState(false);
  const levelId = useId();

  const logs = useReadApplicationLogs(
    place.projectId,
    place.environmentId,
    applicationId,
    {
      ...(level && { level }),
      ...(words && { q: words }),
      ...(traceId && { traceId }),
      ...(runId && { runId }),
      limit: hides && wide ? MAX_LOG_LINES : SHOWN,
    },
    {
      query: {
        retry: retryUnlessEnvironment,
        placeholderData: keepPreviousData,
        refetchInterval: pace > 0 ? pace * 1000 : false,
      },
    },
  );
  // The API does not tell the lines of the console apart: when they took the place of others in a
  // full read, more are asked for, so that enough are left once they are hidden.
  if (
    hides &&
    !wide &&
    (logs.data?.lines.length ?? 0) >= SHOWN &&
    logs.data!.lines.some((line) => isConsoleLine(line.text))
  ) {
    setWide(true);
  }
  const filtered = level !== "" || words !== "" || traceId !== undefined || runId !== undefined;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
        <label htmlFor={levelId} className="text-sm text-muted-foreground">
          {t("logs.level")}
        </label>
        <Select
          id={levelId}
          value={level}
          onChange={(event) => setLevel(event.target.value as ReadApplicationLogsLevel | "")}
          className="text-sm"
        >
          <option value="">{t("logs.levels.all")}</option>
          {LEVELS.map((each) => (
            <option key={each} value={each}>
              {t(`logs.levels.${each}`)}
            </option>
          ))}
        </Select>
        <SearchField label={t("logs.search")} maxLength={200} value={typed} onChange={setTyped} />
        {traceId && (
          <Filter
            label={t("logs.request", { id: shortId(traceId) })}
            onRemove={() => setTraceId(undefined)}
          />
        )}
        {runId && (
          <Filter
            label={t("logs.run", { id: shortId(runId) })}
            onRemove={() => setRunId(undefined)}
          />
        )}
        <ConsoleCallsToggle className="h-8 px-2.5 text-sm pointer-coarse:h-11" />
        <LiveToggle reading={pace > 0} size="default" />
      </div>
      <StaleNotice query={logs} className="px-4 pt-3">
        {t("logs.stale")}
      </StaleNotice>
      <PanelQuery query={logs} loading={t("logs.loading")} ghost={NO_LOGS}>
        {(data) => (
          <Lines
            data={data}
            hides={hides}
            filtered={filtered}
            place={place}
            onTrace={setTraceId}
            onRun={setRunId}
          />
        )}
      </PanelQuery>
    </>
  );
}

/** A filter that a line set, said, with what removes it. */
function Filter({ label, onRemove }: { label: string; onRemove: () => void }) {
  const { t } = useTranslation("monitoring");
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-primary/50 bg-primary/10 py-0.5 pr-0.5 pl-2 font-mono text-xs">
      {label}
      <IconButton label={t("logs.removeFilter", { filter: label })} onClick={onRemove}>
        <X aria-hidden />
      </IconButton>
    </span>
  );
}

const NO_LOGS: AdminLogs = {
  instance: { id: "" },
  lines: Array.from({ length: 6 }, (_, index) => ({
    seq: index + 1,
    time: "2026-01-01T00:00:00.000Z",
    level: "info",
    message: "request completed",
    traceId: null,
    runId: null,
    text: "{}",
    truncated: false,
  })),
  first: 1,
  last: 6,
  limits: { lines: 2000, bytes: 1_000_000, line: 8192 },
};

function Lines({
  data,
  hides,
  filtered,
  place,
  onTrace,
  onRun,
}: {
  data: AdminLogs;
  /** The lines of the requests of the console are left out. */
  hides: boolean;
  filtered: boolean;
  place: EnvironmentPlace;
  onTrace: (traceId: string) => void;
  onRun: (runId: string) => void;
}) {
  const { t } = useTranslation(["monitoring", "common"]);
  const timeZone = usePreference((preferences) => preferences.timeZone);
  // The newest first, as the runs are listed.
  const kept = hides ? data.lines.filter((line) => !isConsoleLine(line.text)) : data.lines;
  const lines = kept.slice(-SHOWN).toReversed();
  const hidden = data.lines.length - kept.length;
  return (
    <>
      {lines.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          {filtered
            ? t("logs.noMatch")
            : hidden > 0
              ? t("logs.onlyConsole", { count: hidden })
              : t("logs.empty")}
        </p>
      ) : (
        <LogTable lines={lines} place={place} timeZone={timeZone} onTrace={onTrace} onRun={onRun} />
      )}
      <p className="border-t px-4 py-3 text-xs text-muted-foreground">
        {lines.length > 0 &&
          `${t(filtered ? "logs.shownFiltered" : "logs.shown", { count: lines.length })} `}
        {t(data.first > 1 ? "logs.keptSome" : "logs.kept", {
          lines: formatCount(data.limits.lines),
          size: t("common:units.megabytes", {
            value: formatTenths(data.limits.bytes / MEGABYTE),
          }),
        })}
      </p>
    </>
  );
}

/**
 * The tab « Journaux » of the page of an API: the end of its log, in a card as on the Monitoring
 * page. Its heading is for a screen reader: the tab says it.
 */
export function LogsTab({
  place,
  name,
  applicationId,
  revision,
  features,
}: {
  place: EnvironmentPlace;
  name: string;
  applicationId: string;
  revision: number | null;
  /** The features its meta lists, when the platform gives them. */
  features?: readonly string[] | undefined;
}) {
  const { t } = useTranslation("monitoring");
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="sr-only">
        {t("logs.title")}
      </h2>
      {measures(revision, features, "logs") ? (
        <div className="@container min-w-0 overflow-hidden rounded-xl border bg-card">
          <Logs place={place} applicationId={applicationId} />
        </div>
      ) : (
        <NotMeasured name={name} revision={revision} what="logs" />
      )}
    </section>
  );
}
