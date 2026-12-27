import { createFileRoute } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useReadSession } from "#src/api/generated/api";
import { ActivitySection } from "#src/components/accounts/activity-section";
import { ApiKeysSection } from "#src/components/accounts/api-keys-section";
import { DeleteAccountSection } from "#src/components/accounts/delete-account-section";
import { GithubSection } from "#src/components/accounts/github-section";
import { usePasskeysEnabled } from "#src/components/accounts/passkeys";
import { PasskeysSection } from "#src/components/accounts/passkeys-section";
import { ProfileSection } from "#src/components/accounts/profile-section";
import { SessionsSection } from "#src/components/accounts/sessions-section";
import { useSignOut } from "#src/components/accounts/use-sign-out";
import { PageBody, PageTitle } from "#src/components/page-frame";
import { PageHeader } from "#src/components/page-header";
import { PageHeading } from "#src/components/page-heading";
import { Button } from "#src/components/ui/button";

export const Route = createFileRoute("/account/")({
  component: AccountPage,
});

/**
 * The account of the person signed in (ADR 0039, 0061): who they are (image, name, address), how
 * they sign in or let a program in (password, passkeys, GitHub, API keys), where they are signed
 * in, what happened to the account, and how to leave. What only changes how the
 * console looks is in the preferences, in this browser.
 */
function AccountPage() {
  const passkeysEnabled = usePasskeysEnabled();
  const { t } = useTranslation(["accounts", "common", "shell"]);
  const account = useReadSession().data?.account;
  const { signOut, sending } = useSignOut();
  const title = t("common:nav.account");

  return (
    <>
      <PageTitle parts={[title]} />
      <PageHeader crumbs={[{ label: title }]} />
      <PageBody width="form" className="gap-6">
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

        <ProfileSection />
        {passkeysEnabled && <PasskeysSection />}
        <GithubSection />
        <SessionsSection />
        <ApiKeysSection />
        <ActivitySection />
        <DeleteAccountSection />
      </PageBody>
    </>
  );
}
