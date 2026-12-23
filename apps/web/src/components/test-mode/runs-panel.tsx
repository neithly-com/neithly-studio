import type { UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import type { AdminRuns } from "#src/api/generated/api.schemas";
import { QueryState, StaleNotice } from "#src/components/load-state";
import { PLACEHOLDER } from "#src/components/run/step-detail";
import { RunStatusPill } from "#src/components/status";
import { Time } from "#src/components/time";
import { cn } from "#src/lib/utils";

/** The latest runs of the environment tested, in the block of the events and the logs. */
export function RunsPanel({
  runs,
  tested,
  chosen,
  onChoose,
}: {
  runs: UseQueryResult<AdminRuns, unknown>;
  tested: { name: string };
  chosen: string | undefined;
  onChoose: (id: string) => void;
}) {
  const { t } = useTranslation(["testMode", "common"]);
  return (
    <nav aria-label={t("runs.latest")} className="-m-3">
      <StaleNotice query={runs} className="border-b px-3 py-2">
        {t("common:stale.runs")}
      </StaleNotice>
      {/* Loading and failed, in a margin of their own; the rows have theirs. */}
      <div className={runs.data ? undefined : "p-3"}>
        <QueryState query={runs} loading={t("runs.loading")}>
          {(data) =>
            data.runs.length === 0 ? (
              <p className={cn(PLACEHOLDER, "p-3")}>
                {t("runs.none", { environment: tested.name })}
              </p>
            ) : (
              <ul className="flex flex-col">
                {data.runs.map((run) => (
                  <li key={run.id}>
                    <button
                      type="button"
                      aria-current={run.id === chosen ? "true" : undefined}
                      onClick={() => onChoose(run.id)}
                      className="flex w-full items-center gap-3 border-b px-3 py-1.5 text-left text-sm hover:bg-muted/40 aria-[current=true]:bg-muted/60"
                    >
                      <span className="min-w-0 truncate font-mono text-xs">{run.workflow}</span>
                      {/* What tells two runs of a workflow apart: the end of the identifier, its
                          start being a time that runs made together share. */}
                      <span className="mr-auto font-mono text-xs text-muted-foreground">
                        {run.id.slice(-4)}
                      </span>
                      <RunStatusPill status={run.status} />
                      <span className="text-xs text-muted-foreground">
                        <Time value={run.createdAt} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          }
        </QueryState>
      </div>
    </nav>
  );
}
