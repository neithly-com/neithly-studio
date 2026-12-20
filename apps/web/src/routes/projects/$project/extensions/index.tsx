import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useProjectOf } from "#src/components/environment-state";
import { extensionsSearch, ExtensionsView } from "#src/components/extensions/extensions-view";
import { MissingProject } from "#src/components/load-state";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader, projectCrumb } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { projectExtensionsLink } from "#src/lib/links";

export const Route = createFileRoute("/projects/$project/extensions/")({
  validateSearch: extensionsSearch,
  component: ProjectExtensionsPage,
});

/**
 * The extensions of the instance seen from a project: those its applications use first, then the
 * others, which any of its new applications can use (they are installed for the whole instance).
 */
function ProjectExtensionsPage() {
  const { t } = useTranslation(["extensions", "common"]);
  const params = Route.useParams();
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const { projects, project, missing } = useProjectOf(params.project);
  const title = t("common:nav.extensions");
  return (
    <>
      <PageTitle parts={[title, project?.name]} />
      <PageHeader crumbs={[projectCrumb(params.project, { project, missing }), { label: title }]} />
      {project ? (
        <PageBody>
          <PageHeading>{title}</PageHeading>
          <ExtensionsView
            key={project.id}
            project={project}
            filters={filters}
            onFilters={(change) =>
              void navigate({ search: (previous) => ({ ...previous, ...change }), replace: true })
            }
            linkTo={(extension) => ({
              ...projectExtensionsLink(project.slug, extension),
              search: { ...filters, extension },
              replace: true,
            })}
          />
        </PageBody>
      ) : (
        <MissingProject query={projects} heading={title} />
      )}
    </>
  );
}
