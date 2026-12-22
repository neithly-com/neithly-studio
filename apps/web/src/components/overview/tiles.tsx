import { CircleSlash, Timer } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { EnvironmentHealth } from "#src/api/generated/api.schemas";
import { RunStatusIcon, STATUS_TEXT } from "#src/components/status";
import { formatCount } from "#src/lib/format";
import { failuresOf, runsAndCalls, startedOf } from "#src/lib/runs/calls";
import { cn } from "#src/lib/utils";

/** An environment whose runs its reader read: their counts, as the project counted them. */
export type UpState = Extract<EnvironmentHealth["environment"], { state: "up" }>;

function Tile({
  label,
  value,
  icon,
  tone,
  hint,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  tone?: string;
  hint?: string | undefined;
}) {
  return (
    <div className="min-w-0 rounded-xl border bg-card px-4 py-3">
      {/* The icon stays on the first line of a label that wraps. */}
      <dt className="flex items-start gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </dt>
      <dd
        className={cn("mt-1 font-mono text-2xl font-semibold whitespace-nowrap tabular-nums", tone)}
      >
        {formatCount(value)}
      </dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

/**
 * What needs a look, in numbers the project counted, never the page. Two tiles a row on a phone,
 * three on a tablet or beside the sidebar, six on a wide screen: by the width of the page. Every
 * row as tall as the tallest, which a hint makes taller.
 */
export function Tiles({ state }: { state: UpState }) {
  const { t } = useTranslation("dashboard");
  const count = (status: string) => state.runs[status] ?? 0;
  // From revision 25, the calls of the routes are counted with the runs, and what they refused has
  // a tile of its own: that of the paused runs then shows only when there are some.
  const recent = state.recent;
  const calls = recent?.calls;
  return (
    <dl className="grid auto-rows-fr grid-cols-2 gap-3 @2xl/page:grid-cols-3 @6xl/page:grid-cols-6">
      <Tile
        label={t("tiles.running")}
        value={count("running")}
        icon={<RunStatusIcon status="running" />}
        tone={count("running") ? STATUS_TEXT.running : undefined}
      />
      <Tile
        label={t("tiles.queued")}
        value={count("pending")}
        icon={<RunStatusIcon status="pending" />}
      />
      <Tile
        label={t("tiles.dormant")}
        value={count("sleeping") + count("waiting")}
        icon={<RunStatusIcon status="waiting" />}
        hint={t("tiles.dormantHint", {
          waiting: formatCount(count("waiting")),
          sleeping: formatCount(count("sleeping")),
        })}
      />
      {count("blocked") ? (
        <Tile
          label={t("tiles.pausedOrBlocked")}
          value={count("paused") + count("blocked")}
          icon={<RunStatusIcon status="blocked" />}
          tone={STATUS_TEXT.blocked}
          hint={t("tiles.blockedHint", {
            count: count("blocked"),
            paused: formatCount(count("paused")),
          })}
        />
      ) : (
        (!calls || count("paused") > 0) && (
          <Tile
            label={t("tiles.paused")}
            value={count("paused")}
            icon={<RunStatusIcon status="paused" />}
          />
        )
      )}
      {recent ? (
        <>
          <Tile
            label={t("tiles.failedIn", { hours: recent.hours })}
            value={failuresOf(recent)}
            icon={<RunStatusIcon status="failed" />}
            tone={failuresOf(recent) ? STATUS_TEXT.failed : undefined}
            hint={calls && runsAndCalls(recent.failed, calls.failed)}
          />
          {calls && (
            <Tile
              label={t("tiles.refusedIn", { hours: recent.hours })}
              value={calls.refused}
              icon={<CircleSlash aria-hidden className="size-4 shrink-0 text-status-waiting" />}
              tone={calls.refused ? STATUS_TEXT.waiting : undefined}
              hint={t("tiles.refusedHint")}
            />
          )}
          <Tile
            label={t("tiles.startedIn", { hours: recent.hours })}
            value={startedOf(recent)}
            icon={<Timer aria-hidden className="size-4 shrink-0" />}
            hint={calls && runsAndCalls(recent.runs, calls.total)}
          />
        </>
      ) : (
        <>
          <Tile
            label={t("tiles.failed")}
            value={count("failed")}
            icon={<RunStatusIcon status="failed" />}
          />
          <Tile
            label={t("tiles.completed")}
            value={count("completed")}
            icon={<RunStatusIcon status="completed" />}
          />
        </>
      )}
    </dl>
  );
}
