import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { AdminRun } from "#src/api/generated/api.schemas";
import { CodeView } from "#src/components/code-view";
import { ErrorPanel } from "#src/components/error-panel";
import { PLACEHOLDER } from "#src/components/run/step-detail";
import { Segmented } from "#src/components/ui/segmented";
import { cn } from "#src/lib/utils";

/**
 * What the run received, gave and how it failed, and the whole answer of the API. The error is
 * always drawn, under the input and the output, even when it is the one of the step shown above:
 * a reader must not have to ask for it.
 */
export function RunValues({ run }: { run: AdminRun }) {
  const { t } = useTranslation("run");
  const [view, setView] = useState<"values" | "raw">("values");
  const file = run.id.slice(0, 8);
  // Two columns only for two blocks: the input alone takes the width, not half of it.
  const pair = run.output !== null;
  return (
    <section aria-labelledby="values" className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="values" className="text-sm font-semibold">
          {t("values.title")}
        </h2>
        <Segmented
          size="sm"
          fill
          label={t("values.view")}
          value={view}
          onChange={setView}
          options={[
            { value: "values", label: t("values.parts") },
            { value: "raw", label: t("values.raw") },
          ]}
        />
      </div>
      {view === "raw" ? (
        <CodeView value={run} title="GET /admin/v1/runs/:id" filename={`run-${file}`} />
      ) : (
        <>
          {/* `items-start`: a block is as tall as its value, not as its neighbour. */}
          <div className={cn("grid grid-cols-1 items-start gap-4", pair && "xl:grid-cols-2")}>
            {run.input === null ? (
              <section aria-label={t("values.input")} className={PLACEHOLDER}>
                {t("values.noInput")}
              </section>
            ) : (
              <CodeView
                value={run.input}
                title={t("values.input")}
                filename={`run-${file}-input`}
              />
            )}
            {run.output !== null && (
              <CodeView
                value={run.output}
                title={t("values.output")}
                filename={`run-${file}-output`}
              />
            )}
          </div>
          {run.error !== null && <ErrorPanel error={run.error} title={t("values.error")} />}
        </>
      )}
    </section>
  );
}
