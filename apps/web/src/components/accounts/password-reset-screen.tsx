import { PASSWORD_MIN, passwordSchema } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import {
  getReadSessionQueryKey,
  resetPassword,
  useReadPasswordReset,
} from "#src/api/generated/api";
import { Screen } from "#src/components/accounts/session-gate";
import { useAppForm } from "#src/components/app-form";
import { PageLoadError } from "#src/components/load-state";
import { statusOf } from "#src/lib/api-error";
import { homeLink } from "#src/lib/links";

/**
 * The page a link of reset opens (ADR 0061), alone and centred like the sign-in: whose password
 * it is, then the new one. Signed in by the answer. A link unknown, used or ended says so, in
 * one way.
 */
export function PasswordResetScreen({ token }: { token: string }) {
  const { t } = useTranslation(["accounts", "shell"]);
  const reset = useReadPasswordReset(token);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const form = useAppForm({
    defaultValues: { password: "" },
    validators: { onSubmit: z.object({ password: passwordSchema }) },
    onSubmit: async ({ value }) => {
      await resetPassword({ token, password: value.password });
      await queryClient.invalidateQueries({ queryKey: getReadSessionQueryKey() });
      await navigate(homeLink());
    },
  });
  if (reset.isError && statusOf(reset.error) === 404) {
    return (
      <Screen
        icon={<KeyRound />}
        title={t("accounts:reset.gone")}
        hint={t("accounts:reset.goneHint")}
      >
        {null}
      </Screen>
    );
  }
  if (reset.isError) {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <PageLoadError onRetry={() => reset.refetch()}>
          {t("accounts:reset.unreadable")}
        </PageLoadError>
      </main>
    );
  }
  if (!reset.data) return null;
  return (
    <Screen
      icon={<KeyRound />}
      title={t("accounts:reset.title")}
      hint={t("accounts:reset.hint", { email: reset.data.email })}
    >
      <form.AppForm>
        <form.Form>
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label={t("accounts:reset.password")}
                description={t("shell:account.first.passwordHint", { min: PASSWORD_MIN })}
                type="password"
                autoComplete="new-password"
              />
            )}
          </form.AppField>
          <form.SubmitButton>{t("accounts:reset.submit")}</form.SubmitButton>
        </form.Form>
      </form.AppForm>
    </Screen>
  );
}
