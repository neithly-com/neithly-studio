import { ScrollText } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Logs } from "#src/components/app-logs";
import {
  type MeasureWindow,
  measures,
  NotMeasured,
  Performance,
  WindowChoice,
} from "#src/components/app-performance";
import { Panel } from "#src/components/panel";
import type { EnvironmentPlace } from "#src/lib/links";

/**
 * The tab « Monitoring » of the page of an API: its measures over the window it picks, then the end
 * of its log, as the monitoring of the environment lays them out. They were two tabs; a reader who
 * looks at one wants the other (a slow route, the lines around it).
 */
export function MonitoringTab({
  place,
  name,
  applicationId,
  revision,
  features,
  trace,
}: {
  place: EnvironmentPlace;
  name: string;
  applicationId: string;
  revision: number | null;
  /** The features its meta lists, when the platform gives them. */
  features?: readonly string[] | undefined;
  /** The request whose lines the log shows at first, by its trace. */
  trace?: string | undefined;
}) {
  const { t } = useTranslation("monitoring");
  const [span, setSpan] = useState<MeasureWindow>("1h");
  const headingId = useId();
  const measured = measures(revision, features);
  // A link to the lines of a request: the log is under the measures, out of sight on a small screen.
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (trace !== undefined) {
      log.current?.scrollIntoView({ block: "start" });
    }
  }, [trace]);
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby={headingId} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 id={headingId} className="text-base font-semibold">
            {t("performance.title")}
          </h2>
          {measured && <WindowChoice value={span} onChange={setSpan} />}
        </div>
        {measured ? (
          <Performance place={place} applicationId={applicationId} span={span} />
        ) : (
          <NotMeasured name={name} revision={revision} what="measures" />
        )}
      </section>
      <div ref={log} className="scroll-mt-[calc(var(--header-h)+1rem)]">
        <Panel title={t("logs.title")} icon={ScrollText}>
          {measures(revision, features, "logs") ? (
            <Logs key={trace ?? ""} place={place} applicationId={applicationId} trace={trace} />
          ) : (
            <div className="p-4">
              <NotMeasured name={name} revision={revision} what="logs" />
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
