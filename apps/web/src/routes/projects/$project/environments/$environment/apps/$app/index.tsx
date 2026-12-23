import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SearchX, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { ApplicationView } from "#src/components/application-view";
import { usePlace } from "#src/components/environment-state";
import { BackLink, Loading, PageLoadError, PageState } from "#src/components/load-state";
import { LocalGated } from "#src/components/local-gated";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { environmentCrumbs, HeaderAction, PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { APPLICATION_TABS } from "#src/lib/address/tabs";
import { environmentSettingsLink, type EnvironmentPlace, homeLink } from "#src/lib/links";

// In `$app/index.tsx`: a route file whose name starts with `$` reloads the page of a browser test.
export const Route = createFileRoute("/projects/$project/environments/$environment/apps/$app/")({
  // The part of an API shown; none: its overview.
  validateSearch: z.object({
    // « performance » and « logs » were tabs of their own: an address kept from then lands on
    // the tab that holds both.
    tab: z
      .preprocess(
        (value) => (value === "performance" || value === "logs" ? "monitoring" : value),
        z.enum(APPLICATION_TABS),
      )
      .optional()
      .catch(undefined),
    /** The request whose lines the log shows, by its trace. */
    trace: z
      .string()
      .regex(/^[0-9a-f]{32}$/)
      .optional()
      .catch(undefined),
  }),
  component: GatedApplicationPage,
});

/** An application of the project in an environment. */
function ApplicationPage() {
  const { t } = useTranslation(["application", "common"]);
  const params = Route.useParams();
  const { tab, trace } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { projects, project, environment, missing, place } = usePlace(
    params.project,
    params.environment,
  );
  const application = project?.applications.find((candidate) => candidate.slug === params.app);
  const ids: EnvironmentPlace = place ?? {
    project: params.project,
    environment: params.environment,
    projectId: "",
    environmentId: "",
  };
  const crumbs = environmentCrumbs(
    ids,
    { project: project?.name, environment: environment?.name, missing },
    { label: application?.name ?? t("common:words.application") },
  );

  if (!project || !environment || !place || !application) {
    const title =
      projects.data && (!environment || !application)
        ? t("missing")
        : t("common:words.application");
    return (
      <>
        <PageTitle parts={[title, environment?.name, project?.name]} />
        <PageHeader crumbs={crumbs} />
        {projects.data !== undefined ? (
          <PageState
            icon={SearchX}
            heading={<PageHeading>{title}</PageHeading>}
            actions={<BackLink {...homeLink()}>{t("common:actions.backToProjects")}</BackLink>}
          >
            <p>{t("missingHint")}</p>
          </PageState>
        ) : projects.isPending ? (
          <PageBody>
            <PageHeading>{title}</PageHeading>
            <Loading />
          </PageBody>
        ) : (
          <PageLoadError heading={<PageHeading>{title}</PageHeading>} onRetry={projects.refetch}>
            {t("loadFailed")}
          </PageLoadError>
        )}
      </>
    );
  }

  return (
    <>
      <PageTitle parts={[application.name, environment.name, project.name]} />
      <PageHeader
        crumbs={crumbs}
        environment={environment}
        actions={
          <HeaderAction
            icon={<Settings aria-hidden />}
            label={t("common:nav.environmentSettings")}
            link={environmentSettingsLink(place)}
          />
        }
      />
      <PageBody className="gap-6">
        <ApplicationView
          project={project}
          environment={environment}
          application={application}
          place={place}
          tab={tab}
          trace={trace}
          onTab={(next) =>
            void navigate({
              // The request of a link is said by its own tab only.
              search: { tab: next === "overview" ? undefined : next },
            })
          }
        />
      </PageBody>
    </>
  );
}

/** Local not linked: its setup in place of the page. */
function GatedApplicationPage() {
  return (
    <LocalGated page="applications">
      <ApplicationPage />
    </LocalGated>
  );
}
