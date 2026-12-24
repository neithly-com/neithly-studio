import { PASSWORD_MAX, PASSWORD_MIN, passwordSchema } from "@repo/schemas";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { useChangePassword } from "#src/api/generated/api";
import { RowActions } from "#src/components/accounts/editable-row";
import { useGithubEnabled } from "#src/components/accounts/github";
import { useAppForm } from "#src/components/app-form";
import { announce } from "#src/lib/ui/announce";

/**
 * The form of the password of the account (ADR 0061), opened from its line of the profile.
 * Changing it asks the current one and signs the other devices out. An account GitHub made has
 * none: it sets one without a current.
 */
export function PasswordForm({ hasPassword, close }: { hasPassword: boolean; close: () => void }) {
  const { t } = useTranslation("accounts");
  const change = useChangePassword();
  const github = useGithubEnabled();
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
      announce(t(hasPassword ? "password.saved" : "password.savedNew"));
      close();
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        <p className="text-sm text-muted-foreground">
          {t(
            hasPassword
              ? "password.hint"
              : github
                ? "password.hintNoneGithub"
                : "password.hintNone",
          )}
        </p>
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
        <RowActions
          close={close}
          save={
            <form.SubmitButton>
              {t(hasPassword ? "password.save" : "password.saveNew")}
            </form.SubmitButton>
          }
        />
      </form.Form>
    </form.AppForm>
  );
}
