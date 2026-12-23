import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { useReadSession } from "#src/api/generated/api";
import { Activity, PeopleView } from "#src/components/accounts/people-view";
import { Missing } from "#src/components/load-state";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { InviteButton } from "#src/components/people/invite-dialog";
import { PageTabs } from "#src/components/ui/page-tabs";
import { ADMIN_TABS } from "#src/lib/address/tabs";

export const Route = createFileRoute("/people/")({
  // The address stays `/people`, so that every older link, the « ? » button and the docs still
  // land here; the tab is its only search parameter, the people being the first.
  validateSearch: z.object({ tab: z.enum(ADMIN_TABS).optional().catch(undefined) }),
  component: AdminPage,
});

/**
 * The administration of the tool (ADR 0039), for the admins: the API refuses the others, and so
 * does this page, before asking it. Its tabs: the people with their invitations, then the activity.
 */
function AdminPage() {
  const { t } = useTranslation(["accounts", "common"]);
  const session = useReadSession();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const title = t("common:nav.people");
  const admin = session.data?.account?.role === "admin";
  const tab = search.tab ?? "people";
  return (
    <>
      <PageTitle parts={[title]} />
      <PageHeader crumbs={[{ label: title }]} />
      <PageBody width="form" className="gap-6">
        <PageHeading>{title}</PageHeading>
        {admin ? (
          <PageTabs
            label={t("accounts:tabs.label")}
            value={tab}
            onChange={(next) =>
              void navigate({ search: (previous) => ({ ...previous, tab: next }), replace: true })
            }
            actions={tab === "people" ? <InviteButton /> : undefined}
            tabs={[
              { value: "people", label: t("accounts:tabs.people"), content: <PeopleView /> },
              { value: "activity", label: t("accounts:tabs.activity"), content: <Activity /> },
            ]}
          />
        ) : (
          <Missing>{t("accounts:onlyAdmins")}</Missing>
        )}
      </PageBody>
    </>
  );
}
