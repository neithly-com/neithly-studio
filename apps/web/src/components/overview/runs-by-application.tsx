import { servesAdmin } from "@repo/schemas";
import { useTranslation } from "react-i18next";

import type { EnvironmentHealth, Project } from "#src/api/generated/api.schemas";
import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Summary } from "#src/components/ui/disclosure";
import { formatCount } from "#src/lib/format";
import { failuresOf, startedOf } from "#src/lib/runs/calls";

/**
 * The runs of the environment by application: what each API's workflows did, in a section that
 * opens. A table of the common base in the card (`--table-bg`): the application stays in view
 * when it scrolls.
 */
export function RunsByApplication({
  project,
  health,
}: {
  project: Project;
  health: EnvironmentHealth;
}) {
  const { t } = useTranslation(["dashboard", "common"]);
  const apis = project.applications.filter((application) => servesAdmin(application));
  if (apis.length < 2) {
    return null;
  }
  return (
    <details className="group rounded-xl border bg-card [--table-bg:var(--card)]">
      <Summary className="rounded-xl px-4 py-2.5 text-sm font-medium hover:bg-row-hover pointer-coarse:min-h-11 pointer-coarse:py-3">
        {t("byApplication.title")}
      </Summary>
      <div className="border-t px-4 py-3">
        <TableFrame label={t("byApplication.table")} room="content" firstWidth="12rem">
          <thead>
            <tr>
              <HeadCell frozen>{t("common:words.application")}</HeadCell>
              <HeadCell width="7rem" className="text-right">
                {t("byApplication.active")}
              </HeadCell>
              <HeadCell width="8rem" className="text-right">
                {t("byApplication.started")}
              </HeadCell>
              <HeadCell width="8rem" className="text-right">
                {t("byApplication.failed")}
              </HeadCell>
            </tr>
          </thead>
          <tbody>
            {apis.map((application) => {
              const figures = health.applications.find(
                (item) => item.applicationId === application.id,
              )?.figures;
              return (
                <tr key={application.id}>
                  <RowHead>{application.name}</RowHead>
                  <Cell className="text-right font-mono tabular-nums">
                    {figures ? formatCount(figures.active) : "—"}
                  </Cell>
                  <Cell className="text-right font-mono tabular-nums">
                    {figures?.recent ? formatCount(startedOf(figures.recent)) : "—"}
                  </Cell>
                  <Cell className="text-right font-mono tabular-nums">
                    {figures?.recent ? formatCount(failuresOf(figures.recent)) : "—"}
                  </Cell>
                </tr>
              );
            })}
          </tbody>
        </TableFrame>
      </div>
    </details>
  );
}
