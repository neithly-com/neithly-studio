import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { useReadSession } from "#src/api/generated/api";
import { ACTIVITY_SORTS } from "#src/components/accounts/activity-table";
import { ActivityView } from "#src/components/accounts/activity-view";
import { PeopleView } from "#src/components/accounts/people-view";
import { Missing } from "#src/components/load-state";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { InviteButton } from "#src/components/people/invite-dialog";
import { PageTabs } from "#src/components/ui/page-tabs";
import { ADMIN_TABS } from "#src/lib/address/tabs";
import { cn } from "#src/lib/utils";

export const Route = createFileRoute("/people/")({
  // The address stays `/people`, so that every older link, the « ? » button and the docs still
  // land here; the tab is its only search parameter, the people being the first.
  // The Activity tab keeps its whole query in the address too (search, filters, order, page).
  validateSearch: z.object({
    tab: z.enum(ADMIN_TABS).optional().catch(undefined),
    q: z.string().max(200).optional().catch(undefined),
    kind: z.string().max(1000).optional().catch(undefined),
    account: z.string().max(1000).optional().catch(undefined),
    actor: z.string().max(1000).optional().catch(undefined),
    period: z.enum(["24h", "7d", "30d"]).optional().catch(undefined),
    sort: z.enum(ACTIVITY_SORTS).optional().catch(undefined),
    direction: z.enum(["asc", "desc"]).optional().catch(undefined),
    offset: z.coerce.number().int().min(0).optional().catch(undefined),
  }),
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
      <PageBody
        width={tab === "activity" ? "wide" : "form"}
        // The table of the activity wants more than the 720 px column, and no more than it needs.
        className={cn("gap-6", tab === "activity" && "max-w-[60rem]")}
      >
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
              {
                value: "activity",
                label: t("accounts:tabs.activity"),
                content: (
                  <ActivityView
                    search={search}
                    onSearch={(next) =>
                      void navigate({ search: { ...next, tab: "activity" }, replace: true })
                    }
                  />
                ),
              },
            ]}
          />
        ) : (
          <Missing>{t("accounts:onlyAdmins")}</Missing>
        )}
      </PageBody>
    </>
  );
}
