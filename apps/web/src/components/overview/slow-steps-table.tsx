import { useTranslation } from "react-i18next";

import type { AdminStepStats } from "#src/api/generated/api.schemas";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { formatCount, formatMs } from "#src/lib/format";

/**
 * The steps of the code ranked by their 95th percentile, on the common table base, inside the card
 * of its panel (`--table-bg`): the step stays in view when it scrolls.
 */
export function SlowStepsTable({ steps }: { steps: AdminStepStats["steps"] }) {
  const { t } = useTranslation(["dashboard", "common"]);
  return (
    <div className="px-4 py-3 [--table-bg:var(--card)]">
      <TableFrame label={t("steps.table")} room="content" firstWidth="11rem">
        <thead>
          <tr>
            <HeadCell frozen>{t("common:words.step")}</HeadCell>
            <HeadCell width="9rem">{t("common:words.workflow")}</HeadCell>
            <HeadCell width="6rem" className="text-right">
              p95
            </HeadCell>
            <HeadCell width="6rem" className="text-right">
              {t("common:nav.runs")}
            </HeadCell>
          </tr>
        </thead>
        <tbody>
          {steps.map((step) => (
            <tr key={`${step.workflow} ${step.step}`} className="align-baseline">
              <RowHead className="font-mono text-[0.8rem]">{step.step}</RowHead>
              <Cell className="font-mono text-[0.8rem] whitespace-nowrap text-muted-foreground">
                {step.workflow}
              </Cell>
              <Cell className="text-right tabular-nums">
                {step.p95 === null ? "—" : formatMs(step.p95)}
              </Cell>
              <Cell className="text-right tabular-nums">{formatCount(step.runs)}</Cell>
            </tr>
          ))}
        </tbody>
      </TableFrame>
    </div>
  );
}
