import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { usePlace } from "#src/components/environment-state";
import { MissingEnvironment, missingPlace } from "#src/components/load-state";
import { FixMigration } from "#src/components/migration-fix/fix-migration";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { environmentCrumbs, PageHeader } from "#src/components/page-header";
import type { EnvironmentPlace } from "#src/lib/links";

export const Route = createFileRoute("/projects/$project/environments/$environment/migration/")({
  // The branch whose migrations Dev would refuse: the one the person is merging.
  validateSearch: z.object({ branch: z.string().min(1).catch("") }),
  component: FixMigrationPage,
});

/** The page that finds what Dev would refuse of a branch's migrations, and fixes it. */
function FixMigrationPage() {
  const { t } = useTranslation(["fixMigration", "common"]);
  const params = Route.useParams();
  const { branch } = Route.useSearch();
  const { projects, project, environment, missing, place } = usePlace(
    params.project,
    params.environment,
  );
  const ids: EnvironmentPlace = place ?? { ...params, projectId: "", environmentId: "" };
  const crumbs = environmentCrumbs(
    ids,
    { project: project?.name, environment: environment?.name, missing },
    { label: t("heading") },
  );
  if (!project || !environment || !place || branch === "") {
    const title = missing ? missingPlace(project) : t("heading");
    return (
      <>
        <PageTitle parts={[title, project?.name]} />
        <PageHeader crumbs={crumbs} />
        <MissingEnvironment query={projects} heading={title} error={t("loadFailed", { why: "" })} />
      </>
    );
  }
  return (
    <>
      <PageTitle parts={[t("heading"), environment.name, project.name]} />
      <PageHeader crumbs={crumbs} environment={environment} />
      <PageBody className="gap-4">
        <FixMigration place={place} environment={environment} branch={branch} />
      </PageBody>
    </>
  );
}
