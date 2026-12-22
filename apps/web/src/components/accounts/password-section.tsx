import { PASSWORD_MAX, PASSWORD_MIN, passwordSchema } from "@repo/schemas";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { useChangePassword, useReadSession } from "#src/api/generated/api";
import { useAppForm } from "#src/components/app-form";
import { Section } from "#src/components/settings-rows";
import { announce } from "#src/lib/ui/announce";

/**
 * The password of the account (ADR 0061). Changing it asks the current one and signs the other
 * devices out. An account GitHub made has none: it sets one without a current.
 */
export function PasswordSection() {
  const { t } = useTranslation("accounts");
  const hasPassword = useReadSession().data?.account?.hasPassword;
  if (hasPassword === undefined) return null;
  return (
    <Section title={t("password.title")}>
      <p className="px-4 py-3 text-sm text-muted-foreground">
        {hasPassword ? t("password.hint") : t("password.hintNone")}
      </p>
      <div className="px-4 py-3">
        <PasswordForm hasPassword={hasPassword} />
      </div>
    </Section>
  );
}

function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const { t } = useTranslation("accounts");
  const change = useChangePassword();
  const form = useAppForm({
    defaultValues: { currentPassword: "", password: "" },
    validators: {
      onSubmit: z.object({
        currentPassword: hasPassword ? z.string().min(1).max(PASSWORD_MAX) : z.string(),
        password: passwordSchema,
      }),
    },
    onSubmit: async ({ value }) => {
      await change.mutateAsync({
        data: {
          password: value.password,
          ...(hasPassword ? { currentPassword: value.currentPassword } : {}),
        },
      });
      form.reset();
      announce(t(hasPassword ? "password.saved" : "password.savedNew"));
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        {hasPassword && (
          <form.AppField name="currentPassword">
            {(field) => (
              <field.TextField
                label={t("password.current")}
                type="password"
                autoComplete="current-password"
              />
            )}
          </form.AppField>
        )}
        <form.AppField name="password">
          {(field) => (
            <field.TextField
              label={t("password.new")}
              description={t("password.newHint", { min: PASSWORD_MIN })}
              type="password"
              autoComplete="new-password"
            />
          )}
        </form.AppField>
        <form.SubmitButton>
          {t(hasPassword ? "password.save" : "password.saveNew")}
        </form.SubmitButton>
      </form.Form>
    </form.AppForm>
  );
}
