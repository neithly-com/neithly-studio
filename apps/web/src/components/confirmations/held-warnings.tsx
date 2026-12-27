import { useTranslation } from "react-i18next";

import { useReadJob } from "#src/api/generated/api";
import type {
  ConfirmationsConfirmationsItem,
  ConfirmationsConfirmationsItemWarningsItem,
} from "#src/api/generated/api.schemas";
import { AnsiText } from "#src/components/ansi-text";
import { lastLines } from "#src/components/checks-status";
import { Consequence } from "#src/components/confirmation";
import { failedStepOf } from "#src/components/job-words";
import { losesRows, MigrationWarnings } from "#src/components/migration-warnings";

type Request = ConfirmationsConfirmationsItem;
type Warning = ConfirmationsConfirmationsItemWarningsItem;

/** Whether authorising it may delete data for good: its button is then the red one. */
export const losesData = (warnings: readonly Warning[]) =>
  warnings.some((warning) => warning.kind === "migrations" && losesRows(warning.warnings));

/** What the checks wrote where they failed, read from their job while the executor keeps it. */
function ChecksFailed({ request, jobId }: { request: Request; jobId: string }) {
  const { t } = useTranslation("confirmations");
  const { data: job, isPending } = useReadJob(request.projectId, jobId, {
    query: { retry: false },
  });
  const output = job?.steps.find((step) => step.status === "failed")?.output;
  const step = job && failedStepOf(job);
  return (
    <Consequence
      tone="warning"
      title={t(request.action.kind === "commit" ? "checks.files" : "checks.branch")}
    >
      <>
        <p>
          {step !== undefined
            ? t("checks.step", { step })
            : t(isPending ? "checks.reading" : "checks.unknown")}
        </p>
        {output !== undefined && output !== "" && (
          <pre
            role="group"
            aria-label={t("checks.output")}
            // Scrolls by the keyboard too.
            tabIndex={0}
            className="mt-1.5 max-h-32 overflow-auto rounded-md border bg-background/60 p-2 font-mono text-xs whitespace-pre-wrap"
          >
            <AnsiText text={lastLines(output) ?? output} />
          </pre>
        )}
      </>
    </Consequence>
  );
}

function Held({ request, warning }: { request: Request; warning: Warning }) {
  const { t } = useTranslation(["confirmations", "editor", "common"]);
  switch (warning.kind) {
    case "migrations":
      return (
        <MigrationWarnings
          warnings={warning.warnings}
          target={request.action.kind === "merge" ? request.action.target : request.action.branch}
        />
      );
    case "checks_failed":
      return <ChecksFailed request={request} jobId={warning.jobId} />;
    case "secrets":
      return (
        <Consequence tone="warning" title={t("editor:commit.secrets.title")}>
          {[
            ...warning.findings.map(({ path, line, kind }) => (
              <>
                <code className="font-mono">{path}</code>
                {t("common:afterLabel", {
                  text: t(`editor:commit.secrets.kinds.${kind}`, { line }),
                })}
              </>
            )),
            t("secretStays"),
          ]}
        </Consequence>
      );
    case "migration_unwritten":
      return (
        <Consequence tone="warning" title={t("unwritten.title")}>
          {t("unwritten.text")}
        </Consequence>
      );
    case "reported":
      return (
        <Consequence tone="warning" title={t("reported")}>
          {warning.problems}
        </Consequence>
      );
  }
}

/** All a person must know before they authorise it: each warning, then what it does not touch. */
export function HeldWarnings({ request }: { request: Request }) {
  const { t } = useTranslation("confirmations");
  const { action, warnings } = request;
  return (
    <>
      {warnings.map((warning) => (
        // One of each kind at most.
        <Held key={warning.kind} request={request} warning={warning} />
      ))}
      {action.kind === "commit" && (
        <Consequence tone="note" title={action.message} listLabel={t("files")}>
          {action.paths.map((path) => (
            <code key={path} className="font-mono">
              {path}
            </code>
          ))}
        </Consequence>
      )}
      <Consequence tone="kept">{t("kept")}</Consequence>
    </>
  );
}
