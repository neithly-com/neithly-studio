import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { extensionsSearch, ExtensionsView } from "#src/components/extensions/extensions-view";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { extensionsLink } from "#src/lib/links";

export const Route = createFileRoute("/extensions/")({
  validateSearch: extensionsSearch,
  component: ExtensionsPage,
});

/**
 * Every extension of the instance (ADR 0032), from the bottom of the sidebar: what will become the
 * marketplace.
 */
function ExtensionsPage() {
  const { t } = useTranslation(["extensions", "common"]);
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const title = t("common:nav.extensions");
  return (
    <>
      <PageTitle parts={[title]} />
      <PageHeader crumbs={[{ label: title }]} />
      <PageBody>
        <PageHeading>{title}</PageHeading>
        <ExtensionsView
          filters={filters}
          onFilters={(change) =>
            void navigate({ search: (previous) => ({ ...previous, ...change }), replace: true })
          }
          linkTo={(extension) => ({
            ...extensionsLink(extension),
            search: { ...filters, extension },
            replace: true,
          })}
        />
      </PageBody>
    </>
  );
}
