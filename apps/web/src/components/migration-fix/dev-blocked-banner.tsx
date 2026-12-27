import { Link, useParams, useRouterState } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useListProjects, useReadDev, useTryMigrations } from "#src/api/generated/api";
import { blockingMigration } from "#src/components/blocking-migrations";
import { refusedBy } from "#src/components/migration-fix/trial-summary";
import { buttonVariants } from "#src/components/ui/button";
import { WritersOnly } from "#src/components/writers-only";
import { fixMigrationLink } from "#src/lib/links";
import { useCanWrite } from "#src/lib/rights";

/**
 * Across the top of every page of the project when its last deploy stopped on a migration and the rows it
 * holds are why (the mockup « Dev bloqué », H4): what stops it is said, and the page that fixes it
 * is one click away. Nothing when the deploy failed for another reason, or runs: the badge of Dev
 * says those.
 */
export function DevBlockedBanner() {
  const { t } = useTranslation("fixMigration");
  const { project: projectSlug } = useParams({ strict: false }) as { project?: string };
  const onFixPage = useRouterState({
    select: (state) => state.location.pathname.endsWith("/migration"),
  });
  const projects = useListProjects();
  const project = projects.data?.projects.find((one) => one.slug === projectSlug);
  // On every page of the project, the editor included: Dev is where the code goes.
  const environment = project?.environments.find((one) => one.slug === "dev");
  const isDev = environment !== undefined;
  // The trial locks the tables of Dev for a moment: asked only for those who can fix, once in a while.
  const canWrite = useCanWrite();
  const dev = useReadDev(project?.id ?? "", environment?.id ?? "", {
    query: { enabled: isDev && !onFixPage },
  });
  const job = dev.data?.job ?? undefined;
  const stopped = job !== undefined && job.status === "failed" ? blockingMigration(job) : undefined;
  const trial = useTryMigrations(
    project?.id ?? "",
    { branch: job?.branch ?? "" },
    {
      query: {
        enabled: stopped !== undefined && !onFixPage && canWrite,
        staleTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: false,
      },
    },
  );
  const refused = refusedBy(trial.data);
  if (!isDev || onFixPage || project === undefined || environment === undefined || !job) {
    return null;
  }
  if (stopped === undefined || refused === undefined) return null;
  return (
    <div
      role="alert"
      aria-label={t("blocked.label", { environment: environment.name })}
      className="flex flex-wrap items-center gap-3 border-b border-status-waiting/40 bg-status-waiting/10 px-4 py-2 text-sm md:px-6"
    >
      <TriangleAlert aria-hidden className="size-4 flex-none text-status-waiting" />
      <p className="min-w-0 flex-1">
        {t(refused.count === 0 ? "blocked.statementBlocked" : "blocked.text", {
          environment: environment.name,
          branch: job.branch,
          name: stopped,
          count: refused.count,
          tables: t("tablesCount", { count: refused.tables }),
        })}
      </p>
      <WritersOnly>
        <Link
          {...fixMigrationLink(
            { project: project.slug, environment: environment.slug },
            job.branch,
          )}
          className={buttonVariants({ size: "sm" })}
        >
          {t("blocked.fix")}
        </Link>
      </WritersOnly>
    </div>
  );
}
