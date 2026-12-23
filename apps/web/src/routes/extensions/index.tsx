import { createFileRoute, redirect } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useListProjects } from "#src/api/generated/api";
import { ExtensionsView } from "#src/components/extensions/extensions-view";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { extensionsSearch } from "#src/lib/address/extensions-search";
import { extensionLink } from "#src/lib/links";

export const Route = createFileRoute("/extensions/")({
  validateSearch: extensionsSearch,
  // A link kept from when an extension opened in a side panel (`?extension=`): its page is its own.
  beforeLoad: ({ search }) => {
    if (search.extension !== undefined) {
      throw redirect({
        ...extensionLink(search.extension, { project: search.project }),
        replace: true,
      });
    }
  },
  component: ExtensionsPage,
});

/**
 * Every extension of the instance (ADR 0032), from the bottom of the sidebar: what will become the
 * marketplace. Opened from a project (`project`), those its applications use come first; a project
 * that is gone, or none, shows them all at once.
 */
function ExtensionsPage() {
  const { t } = useTranslation(["extensions", "common"]);
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const projects = useListProjects({ query: { enabled: filters.project !== undefined } });
  const project =
    filters.project === undefined
      ? undefined
      : projects.data?.projects.find((candidate) => candidate.slug === filters.project);
  const title = t("common:nav.extensions");
  return (
    <>
      <PageTitle parts={[title]} />
      <PageHeader crumbs={[{ label: title }]} />
      <PageBody>
        <PageHeading>{title}</PageHeading>
        <ExtensionsView
          key={project?.id}
          project={project}
          filters={filters}
          onFilters={(change) =>
            void navigate({ search: (previous) => ({ ...previous, ...change }), replace: true })
          }
        />
      </PageBody>
    </>
  );
}
