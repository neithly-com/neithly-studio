import { acceptInvitationSchema, PASSWORD_MIN } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { UserRoundPlus } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
  acceptInvitation,
  getReadSessionQueryKey,
  useReadInvitation,
} from "#src/api/generated/api";
import {
  GithubButton,
  GithubNotice,
  useGithubEnabled,
  useGithubResult,
} from "#src/components/accounts/github";
import { Screen } from "#src/components/accounts/session-gate";
import { useAppForm } from "#src/components/app-form";
import { PageLoadError } from "#src/components/load-state";
import { homeLink } from "#src/lib/links";

/**
 * The page a link of invitation opens (ADR 0039), alone and centred like the screens of the
 * sign-in: the role it gives, then the name, the address and the password of the person. An
 * unknown, used or ended link says so, in one way.
 */
export function InvitationScreen({ token }: { token: string }) {
  const { t } = useTranslation(["accounts", "shell"]);
  const invitation = useReadInvitation(token);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const github = useGithubEnabled();
  const githubResult = useGithubResult();
  const form = useAppForm({
    defaultValues: { name: "", email: "", password: "" },
    validators: { onSubmit: acceptInvitationSchema.omit({ token: true }) },
    onSubmit: async ({ value }) => {
      try {
        await acceptInvitation({ ...value, token });
      } catch (error) {
        if ((error as { status?: number }).status === 409) {
          throw Object.assign(new Error(t("accounts:accept.taken")), { status: 409 });
        }
        throw error;
      }
      // Signed in by the answer: the session is read again, then the console is shown.
      await queryClient.invalidateQueries({ queryKey: getReadSessionQueryKey() });
      await navigate(homeLink());
    },
  });
  if (invitation.isError && (invitation.error as unknown as { status?: number }).status === 404) {
    return (
      <Screen
        icon={<UserRoundPlus />}
        title={t("accounts:accept.gone")}
        hint={t("accounts:accept.goneHint")}
      >
        {null}
      </Screen>
    );
  }
  if (invitation.isError) {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <PageLoadError onRetry={() => invitation.refetch()}>
          {t("accounts:accept.unreadable")}
        </PageLoadError>
      </main>
    );
  }
  if (!invitation.data) return null;
  // Whole sentences, chosen by how many projects the link opens: a long list is never written out.
  const hint = ({ role, invitedBy, projectCount, projectNames }: typeof invitation.data) => {
    const [first = "", second = "", third = ""] = projectNames;
    const values = { name: invitedBy, role: t(`accounts:roles.${role}`), first, second, third };
    if (projectCount === 0) return t("accounts:accept.hint", values);
    if (projectCount === 1) return t("accounts:accept.hintOne", values);
    if (projectCount === 2) return t("accounts:accept.hintTwo", values);
    if (projectCount === 3) return t("accounts:accept.hintThree", values);
    return t("accounts:accept.hintMore", { ...values, count: projectCount - 2 });
  };
  return (
    <Screen
      icon={<UserRoundPlus />}
      title={t("accounts:accept.title")}
      hint={hint(invitation.data)}
    >
      <form.AppForm>
        <form.Form>
          <form.AppField name="name">
            {(field) => <field.TextField label={t("shell:account.name")} autoComplete="name" />}
          </form.AppField>
          <form.AppField name="email">
            {(field) => (
              <field.TextField label={t("shell:account.email")} type="email" autoComplete="email" />
            )}
          </form.AppField>
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label={t("shell:account.password")}
                description={t("shell:account.first.passwordHint", { min: PASSWORD_MIN })}
                type="password"
                autoComplete="new-password"
              />
            )}
          </form.AppField>
          <form.SubmitButton>{t("accounts:accept.create")}</form.SubmitButton>
        </form.Form>
      </form.AppForm>
      {github && (
        <GithubButton intent="invite" token={token}>
          {t("accounts:accept.github")}
        </GithubButton>
      )}
      <GithubNotice result={githubResult} keys="accounts:accept.githubResults" />
    </Screen>
  );
}
