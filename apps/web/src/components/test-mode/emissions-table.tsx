import { useTranslation } from "react-i18next";

import type { TestEmissionsEmissionsItem as Emission } from "#src/api/generated/api.schemas";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Time } from "#src/components/time";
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

/**
 * The emissions of the environment tested, the latest first. `sent` holds the ones this console sent.
 * The dock scrolls itself, so the frame grows with its rows and the titles do not stay in view; the
 * time is the frozen column, as it is the one value that is never the same twice.
 */
export function EmissionsTable({ emissions, sent }: { emissions: Emission[]; sent: Set<string> }) {
  const { t } = useTranslation("testMode");
  return (
    <TableFrame label={t("emissions.table")} room="content" firstWidth="5rem">
      <thead>
        <tr>
          <HeadCell frozen className="py-1.5 text-xs font-medium">
            {t("emissions.time")}
          </HeadCell>
          <HeadCell width="9rem" className="py-1.5 text-xs font-medium">
            {t("emissions.direction")}
          </HeadCell>
          <HeadCell width="11rem" className="py-1.5 text-xs font-medium">
            {t("emissions.event")}
          </HeadCell>
          <HeadCell className="min-w-64 py-1.5 text-xs font-medium">
            {t("emissions.payload")}
          </HeadCell>
        </tr>
      </thead>
      <tbody>
        {emissions.toReversed().map((emission) => {
          const payload = JSON.stringify(emission.payload);
          return (
            <tr key={emission.id} className="align-top">
              <RowHead className="py-1 text-xs whitespace-nowrap text-muted-foreground">
                <Time value={emission.createdAt} />
              </RowHead>
              <Cell className={cn("py-1 whitespace-nowrap", directionClass(emission, sent))}>
                {directionOf(emission, sent)}
              </Cell>
              {/* 11 rem, a name of the code being cut on one line, whole in its title. */}
              <Cell
                cut={emission.event}
                className="w-44 min-w-44 py-1 font-mono text-xs whitespace-nowrap [--cut:11rem]"
              >
                {emission.event}
              </Cell>
              {/* All the room that is left: a zero maximum keeps a long value from widening the
                  table, which the width of 100% then fills; 16 rem at least when the frame scrolls. */}
              <Cell
                cut={payload}
                className="w-full max-w-0 min-w-64 py-1 font-mono text-xs [--cut:100%]"
              >
                {payload}
              </Cell>
            </tr>
          );
        })}
      </tbody>
    </TableFrame>
  );
}
