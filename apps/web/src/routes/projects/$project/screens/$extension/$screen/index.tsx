import { sayIn } from "@repo/schemas";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { useProjectOf } from "#src/components/environment-state";
import { ScreenBody } from "#src/components/extension-screens/screen-view";
import { useProjectScreens } from "#src/components/extension-screens/use-screens";
import { Loading, Missing, MissingProject, PageLoadError } from "#src/components/load-state";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader, projectCrumb } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";

export const Route = createFileRoute("/projects/$project/screens/$extension/$screen/")({
  validateSearch: z.object({ branch: z.string().optional().catch(undefined) }),
  component: ExtensionScreenPage,
});

/**
 * A screen an extension brings (ADR 0090), found by the folder of its package and its id, on a
 * branch: read from its files, changes included, and drawn with the closed vocabulary of the tool.
 */
function ExtensionScreenPage() {
  const { t, i18n } = useTranslation(["screens", "common"]);
  const params = Route.useParams();
  const search = Route.useSearch();
  const { projects, project, missing } = useProjectOf(params.project);
  const { branch, read, screens } = useProjectScreens(project, search.branch);
  const found = screens.find(
    (each) => each.extension === params.extension && each.screen.id === params.screen,
  );
  const title = found ? sayIn(i18n.language, found.screen.title, found.messages) : params.screen;
  return (
    <>
      <PageTitle parts={[title, project?.name]} />
      <PageHeader crumbs={[projectCrumb(params.project, { project, missing }), { label: title }]} />
      {!project ? (
        <MissingProject query={projects} heading={title} />
      ) : read.data && found && branch ? (
        <PageBody width="form">
          <PageHeading>{title}</PageHeading>
          <ScreenBody
            body={found.screen.body}
            where={{
              projectId: project.id,
              branch,
              extension: found.extension,
              messages: found.messages,
              screens,
              documents: read.data?.documents ?? [],
            }}
          />
        </PageBody>
      ) : read.data ? (
        <PageBody width="form">
          <Missing>{t("notFound", { branch })}</Missing>
        </PageBody>
      ) : read.isError ? (
        <PageLoadError heading={title} onRetry={() => void read.refetch()}>
          {t("loadFailed")}
        </PageLoadError>
      ) : (
        <PageBody width="form">
          <Loading>{t("loading")}</Loading>
        </PageBody>
      )}
    </>
  );
}
