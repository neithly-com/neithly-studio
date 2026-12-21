import { createFileRoute } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useReadSession } from "#src/api/generated/api";
import { ApiKeysSection } from "#src/components/accounts/api-keys-section";
import { GithubSection } from "#src/components/accounts/github-section";
import { PasskeysSection } from "#src/components/accounts/passkeys-section";
import { useSignOut } from "#src/components/accounts/use-sign-out";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { Button } from "#src/components/ui/button";

export const Route = createFileRoute("/account/")({
  component: AccountPage,
});

/**
 * The account of the person signed in (ADR 0039): who they are, and how they sign in or let a
 * program in: their passkeys, their API keys, their GitHub account. What only changes how the
 * console looks is in the preferences, in this browser.
 */
function AccountPage() {
  const { t } = useTranslation(["accounts", "common", "shell"]);
  const account = useReadSession().data?.account;
  const { signOut, sending } = useSignOut();
  const title = t("common:nav.account");

  return (
    <>
      <PageTitle parts={[title]} />
      <PageHeader crumbs={[{ label: title }]} />
      <PageBody width="narrow" className="gap-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0 grow basis-56">
            <PageHeading>{title}</PageHeading>
            {account && (
              <p className="truncate text-sm text-muted-foreground">
                {t("accounts:account.identity", {
                  name: account.name,
                  email: account.email,
                  role: t(`accounts:roles.${account.role}`),
                })}
              </p>
            )}
          </div>
          {account && (
            <Button variant="outline" size="sm" disabled={sending} onClick={() => void signOut()}>
              <LogOut aria-hidden /> {t("shell:account.signOutShort")}
            </Button>
          )}
        </div>

        <PasskeysSection />
        <ApiKeysSection />
        <GithubSection />
      </PageBody>
    </>
  );
}
