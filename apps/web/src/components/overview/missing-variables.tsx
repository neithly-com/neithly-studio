import { Link } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { Trans, useTranslation } from "react-i18next";

import { useReadEnvironmentVariables } from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { sentenceLink } from "#src/components/ui/text-link";
import { listOf } from "#src/lib/format";
import { type EnvironmentPlace, environmentSettingsLink } from "#src/lib/links";

/**
 * The variables the code of an application expects that its environment has no value for: their
 * names, never a value (ADR 0043). Said only when there is something to say: a failed read, or
 * an API too old to tell, leaves the page as it was, and nothing missing says nothing.
 */
export function MissingVariables({ ids, project }: { ids: EnvironmentPlace; project: Project }) {
  // Dev takes its values in its settings (ADR 0082); the others where they are hosted.
  const environment = project.environments.find((item) => item.id === ids.environmentId);
  const { t } = useTranslation("dashboard");
  const read = useReadEnvironmentVariables(ids.projectId, ids.environmentId, {
    query: { retry: false, staleTime: 60_000 },
  });
  // `data` first: a refetch that fails keeps the last answer (AGENTS.md).
  const lacking = (read.data?.applications ?? []).filter(
    (application) => application.state === "checked" && application.missing.length > 0,
  );
  if (lacking.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="variables" className="flex flex-col gap-3">
      <h2 id="variables" className="text-base font-semibold">
        {t("variables.title")}
      </h2>
      <div className="flex flex-col gap-2 rounded-xl border bg-card px-4 py-3 text-sm">
        <p className="flex items-center gap-2 text-status-waiting">
          <TriangleAlert aria-hidden className="size-4 shrink-0" />
          {t("variables.intro", { count: lacking.length })}
        </p>
        <ul className="flex flex-col gap-1">
          {lacking.map((application) => (
            <li key={application.applicationId}>
              {t("variables.missing", {
                application:
                  project.applications.find((item) => item.id === application.applicationId)
                    ?.name ?? application.applicationId,
                names: listOf(application.missing),
              })}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          {environment?.deployedByTool ? (
            <Trans
              t={t}
              i18nKey="variables.hintByTool"
              components={{
                to: (
                  <Link
                    {...environmentSettingsLink({
                      project: project.slug,
                      environment: environment.slug,
                    })}
                    className={sentenceLink}
                  />
                ),
              }}
            />
          ) : (
            t("variables.hint")
          )}
        </p>
      </div>
    </section>
  );
}
