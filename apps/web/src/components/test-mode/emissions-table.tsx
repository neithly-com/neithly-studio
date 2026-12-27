import { useTranslation } from "react-i18next";

import type { TestEmissionsEmissionsItem as Emission } from "#src/api/generated/api.schemas";
import { Time } from "#src/components/time";
import { CutText } from "#src/components/ui/cut-text";
import { i18n } from "#src/i18n/i18n";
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

/** The emissions of the environment tested, the latest first. `sent` holds the ones this console sent. */
export function EmissionsTable({ emissions, sent }: { emissions: Emission[]; sent: Set<string> }) {
  const { t } = useTranslation("testMode");
  return (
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
  );
}
