import type { StatBucket } from "@repo/schemas";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import type { AdminErrorStats } from "#src/api/generated/api.schemas";
import { Sparkline } from "#src/components/charts/sparkline";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Time } from "#src/components/time";
import { CutText } from "#src/components/ui/cut-text";
import { sentenceLink } from "#src/components/ui/text-link";
import { i18n } from "#src/i18n/i18n";
import { formatCount } from "#src/lib/format";
import { type EnvironmentPlace, runsLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/** The sentence of a curve: its bucket with the most failures, « Par heure, le plus à 14 h : 5 ». */
function peakOf(series: number[], labels: string[], bucket: StatBucket) {
  const max = Math.max(0, ...series);
  return max === 0
    ? i18n.t(`dashboard:errors.noPeak.${bucket}`)
    : i18n.t(`dashboard:errors.peak.${bucket}`, {
        at: labels[series.indexOf(max)],
        runs: formatCount(max),
      });
}

/**
 * The groups of errors of the window, on the common table base, inside the card of its panel
 * (`--table-bg`): the message stays in view when it scrolls. One scale for every curve (`top`): the
 * groups compare by their height.
 */
export function ErrorsTable({
  errors,
  labels,
  bucket,
  top,
  place,
  from,
}: {
  errors: AdminErrorStats["errors"];
  /** The name of each bucket of a curve, for its sentence. */
  labels: string[];
  bucket: StatBucket;
  top: number;
  place: EnvironmentPlace;
  /** The start of the window the failures were counted in. */
  from: string;
}) {
  const { t } = useTranslation(["dashboard", "common"]);
  return (
    <div className="px-4 py-3 [--table-bg:var(--card)]">
      <TableFrame label={t("errors.table")} room="content" firstWidth="16rem">
        <thead>
          <tr>
            <HeadCell frozen>{t("errors.message")}</HeadCell>
            <HeadCell width="9rem">{t("common:words.workflow")}</HeadCell>
            <HeadCell width="9rem">{t("common:words.step")}</HeadCell>
            <HeadCell width="5rem" className="text-right">
              {t("errors.number")}
            </HeadCell>
            <HeadCell width="7.5rem">{t(`errors.perBucket.${bucket}`)}</HeadCell>
            <HeadCell width="9rem">{t("errors.last")}</HeadCell>
            <HeadCell width="7rem">
              <span className="sr-only">{t("common:nav.runs")}</span>
            </HeadCell>
          </tr>
        </thead>
        <tbody>
          {errors.map((error) => (
            <tr key={`${error.workflow} ${error.step} ${error.name} ${error.message}`}>
              <RowHead>
                <CutText
                  className="block truncate"
                  title={t("common:labelled", { label: error.name, text: error.message })}
                >
                  {error.message}
                </CutText>
              </RowHead>
              <Cell className="align-baseline font-mono text-[0.8rem] whitespace-nowrap text-muted-foreground">
                {error.workflow}
              </Cell>
              <Cell className="align-baseline font-mono text-[0.8rem] whitespace-nowrap text-muted-foreground">
                {error.step ?? "—"}
              </Cell>
              <Cell className="text-right align-baseline tabular-nums">
                {formatCount(error.runs)}
              </Cell>
              <Cell className="py-1 align-middle">
                <Sparkline
                  values={error.series}
                  max={top}
                  label={peakOf(error.series, labels, bucket)}
                />
              </Cell>
              <Cell className="align-baseline text-muted-foreground">
                <Time value={error.last} />
              </Cell>
              <Cell className="align-baseline whitespace-nowrap">
                <Link
                  {...runsLink(place, {
                    workflow: error.workflow,
                    status: "failed",
                    since: from,
                    ...(error.step === null ? {} : { step: error.step }),
                    error: error.message,
                  })}
                  className={cn("hit-area text-sm", sentenceLink)}
                >
                  {t("errors.seeRuns")}
                </Link>
              </Cell>
            </tr>
          ))}
        </tbody>
      </TableFrame>
    </div>
  );
}
