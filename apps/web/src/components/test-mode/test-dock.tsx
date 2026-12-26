import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type {
  AdminRuns,
  TestEmissionsEmissionsItem as Emission,
} from "#src/api/generated/api.schemas";
import { LogsTab } from "#src/components/app-logs";
import { FormError } from "#src/components/form";
import { LoadError, Loading } from "#src/components/load-state";
import { useEnvironmentHealth } from "#src/components/sidebar-place";
import { DockEdge } from "#src/components/test-mode/dock-edge";
import { RunsPanel } from "#src/components/test-mode/runs-panel";
import { Time } from "#src/components/time";
import { Combobox } from "#src/components/ui/combobox";
import { CutText } from "#src/components/ui/cut-text";
import { useDrawerWidth } from "#src/components/ui/drawer-edge";
import { PageTabs } from "#src/components/ui/page-tabs";
import { i18n } from "#src/i18n/i18n";
import { unverified } from "#src/lib/environment";
import { eitherOf } from "#src/lib/format";
import { sentIds, type TestedApi, type TestedEnvironment } from "#src/lib/runs/test-mode";
import { cn } from "#src/lib/utils";

/** Where an emission comes from, as the test mode says it. */
function directionOf(emission: Emission, sent: Set<string>) {
  if (sent.has(emission.id)) {
    return i18n.t("testMode:emissions.sentByYou");
  }
  return emission.sourceRunId === null
    ? i18n.t("testMode:emissions.received")
    : i18n.t("testMode:emissions.emitted");
}

/** The colour of a direction, as the statuses give theirs: what you sent, what came in, what ran. */
function directionClass(emission: Emission, sent: Set<string>) {
  if (sent.has(emission.id)) return "text-status-running";
  return emission.sourceRunId === null ? "text-status-waiting" : "text-status-completed";
}

/** Why the emissions could not be read: in a sentence, then what the project or the tool said. */
export interface EmissionsFailure {
  summary: string;
  reason: string;
}

/** The emissions of the environment tested, oldest first, as its runs and its routes made them. */
function EventsPanel({
  tested,
  emissions,
  failure,
}: {
  tested: TestedEnvironment;
  emissions: Emission[] | undefined;
  failure: EmissionsFailure | undefined;
}) {
  const { t } = useTranslation("testMode");
  const sent = sentIds(tested.environmentId);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="text-muted-foreground">
        {t(tested.local ? "emissions.ofLocal" : "emissions.of", { environment: tested.name })}{" "}
        {tested.others.length > 0
          ? t("emissions.staysFrom", {
              environment: tested.name,
              others: eitherOf(tested.others),
            })
          : t("emissions.stays", { environment: tested.name })}
      </p>
      {failure !== undefined && (
        <FormError
          size="inherit"
          message={
            <>
              <span>{failure.summary}</span>
              {failure.reason !== "" && <span> {failure.reason}</span>}
            </>
          }
        />
      )}
      {emissions === undefined ? null : emissions.length === 0 ? (
        <p className="text-muted-foreground">{t("emissions.none")}</p>
      ) : (
        <table className="w-full table-fixed text-left">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="w-24 py-1 font-medium">
                {t("emissions.time")}
              </th>
              <th scope="col" className="w-32 py-1 font-medium">
                {t("emissions.direction")}
              </th>
              <th scope="col" className="w-44 py-1 font-medium">
                {t("emissions.event")}
              </th>
              <th scope="col" className="py-1 font-medium">
                {t("emissions.payload")}
              </th>
            </tr>
          </thead>
          <tbody>
            {emissions.toReversed().map((emission) => (
              <tr key={emission.id} className="border-t align-top">
                <td className="py-1 text-xs text-muted-foreground">
                  <Time value={emission.createdAt} />
                </td>
                <td className={cn("py-1", directionClass(emission, sent))}>
                  {directionOf(emission, sent)}
                </td>
                <td className="truncate py-1 font-mono text-xs">{emission.event}</td>
                <CutText
                  as="td"
                  className="truncate py-1 font-mono text-xs"
                  title={JSON.stringify(emission.payload)}
                >
                  {JSON.stringify(emission.payload)}
                </CutText>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

type DockTab = "runs" | "events" | "logs";

/**
 * The logs of the APIs of the environment tested, as Monitoring shows them (revision 9): a 500 is
 * read without leaving the test mode (test of 2026-12-13, J22). An API chosen where there are
 * several. Every line the API writes, the requests of the test mode among them: its filters by
 * request or by run narrow them.
 */
function TestLogs({ tested, apis }: { tested: TestedEnvironment; apis: TestedApi[] }) {
  const { t } = useTranslation(["testMode", "common"]);
  const health = useEnvironmentHealth(tested);
  const [chosen, setChosen] = useState(apis[0]?.applicationId);
  const api = apis.find((candidate) => candidate.applicationId === chosen) ?? apis[0];
  if (!api) {
    return (
      <p className="text-sm text-muted-foreground">{t("noApi", { environment: tested.name })}</p>
    );
  }
  if (!health.data) {
    return health.isError ? (
      <LoadError onRetry={health.refetch}>{unverified()}.</LoadError>
    ) : (
      <Loading>{t("common:checkingEnvironment")}</Loading>
    );
  }
  const answered = health.data.applications.find(
    (candidate) => candidate.applicationId === api.applicationId,
  );
  const revision = answered?.revision ?? null;
  return (
    <div className="flex flex-col gap-2">
      {apis.length > 1 && (
        <Combobox
          aria-label="API"
          value={api.applicationId}
          wrapperClassName="w-fit"
          compact
          options={apis.map((candidate) => ({
            value: candidate.applicationId,
            label: candidate.name,
          }))}
          onValueChange={setChosen}
        />
      )}
      <LogsTab
        key={api.applicationId}
        place={tested}
        name={api.name}
        applicationId={api.applicationId}
        revision={revision}
        features={answered?.features}
      />
    </div>
  );
}

/** The bottom of the test mode: the emissions of the environment tested, and its logs. */
export function TestDock({
  tested,
  apis,
  emissions,
  emissionsFailure,
  runs,
  chosenRun,
  onChooseRun,
}: {
  tested: TestedEnvironment;
  /** The latest runs, in the same block as the events and the logs. */
  runs: UseQueryResult<AdminRuns, unknown>;
  chosenRun: string | undefined;
  onChooseRun: (id: string) => void;
  /** The APIs of the environment tested, whose logs it shows. */
  apis: TestedApi[];
  emissions: Emission[] | undefined;
  emissionsFailure: EmissionsFailure | undefined;
}) {
  const { t } = useTranslation(["testMode", "common"]);
  const [tab, setTab] = useState<DockTab>("runs");
  const height = useDrawerWidth("test-dock");
  return (
    <section
      aria-label={t("tools")}
      className="relative h-56 min-h-0 overflow-auto border-t p-3"
      style={height.width === undefined ? undefined : { height: height.width }}
    >
      <DockEdge label={t("toolsHeight")} size={height} />
      <PageTabs
        label={t("tools")}
        value={tab}
        onChange={setTab}
        tabs={[
          {
            value: "runs",
            label: t("runs.tab"),
            count: runs.data?.runs.length,
            content: (
              <RunsPanel runs={runs} tested={tested} chosen={chosenRun} onChoose={onChooseRun} />
            ),
          },
          {
            value: "events",
            label: t("common:nav.events"),
            count: emissions?.length,
            content: (
              <EventsPanel tested={tested} emissions={emissions} failure={emissionsFailure} />
            ),
          },
          {
            value: "logs",
            label: t("logs"),
            // Read only while it is shown: the log of an API is read again at the pace of live.
            content: tab === "logs" && <TestLogs tested={tested} apis={apis} />,
          },
        ]}
      />
    </section>
  );
}
