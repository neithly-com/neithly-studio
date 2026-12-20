import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useReadSession } from "#src/api/generated/api";
import { PeopleView } from "#src/components/accounts/people-view";
import { Missing } from "#src/components/load-state";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";

export const Route = createFileRoute("/people/")({
  component: PeoplePage,
});

/**
 * The people of the tool (ADR 0039), for the admins: the API refuses the others, and so does this
 * page, before asking it.
 */
function PeoplePage() {
  const { t } = useTranslation(["accounts", "common"]);
  const session = useReadSession();
  const title = t("common:nav.people");
  const admin = session.data?.account?.role === "admin";
  return (
    <>
      <PageTitle parts={[title]} />
      <PageHeader crumbs={[{ label: title }]} />
      <PageBody width="form">
        <PageHeading>{title}</PageHeading>
        {admin ? <PeopleView /> : <Missing>{t("accounts:onlyAdmins")}</Missing>}
      </PageBody>
    </>
  );
}
