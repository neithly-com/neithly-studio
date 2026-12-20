import { useTranslation } from "react-i18next";

import { type GuidePage, guideLink, guideLinks, guidePage } from "#src/components/guide/guide";
import { Markdown } from "#src/components/markdown";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { type Crumb, PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";

/**
 * A page of the user guide (#567), as `docs/user` writes it: its title as the heading of the page,
 * its sections under it, each with the anchor a help button leads to, and its links to the other
 * pages kept in the console.
 */
export function GuideText({ page, language }: { page: GuidePage; language: string }) {
  const { t } = useTranslation("shell");
  const { title, body, ids } = guidePage(page, language);
  const crumbs: Crumb[] =
    page === "README"
      ? [{ label: t("help.title") }]
      : [{ label: t("help.title"), link: guideLink() }, { label: title }];
  return (
    <>
      <PageTitle parts={page === "README" ? [title] : [title, t("help.title")]} />
      <PageHeader crumbs={crumbs} />
      <PageBody width="narrow" className="gap-4">
        <PageHeading>{title}</PageHeading>
        <Markdown source={body} level={1} links={guideLinks} ids={ids} />
      </PageBody>
    </>
  );
}
