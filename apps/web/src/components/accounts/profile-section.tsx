import { PASSWORD_MAX, profileSchema } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import {
  getReadSessionQueryKey,
  useChangeEmail,
  useReadSession,
  useRemoveAvatar,
  useSetAvatar,
  useUpdateProfile,
} from "#src/api/generated/api";
import { Avatar } from "#src/components/accounts/avatar";
import { EditableRow, RowActions } from "#src/components/accounts/editable-row";
import { useGithubEnabled } from "#src/components/accounts/github";
import { PasswordForm } from "#src/components/accounts/password-form";
import { useAppForm } from "#src/components/app-form";
import { FormError } from "#src/components/form";
import { errorMessage } from "#src/components/form";
import { Section } from "#src/components/settings-rows";
import { Button } from "#src/components/ui/button";
import { shrinkImage } from "#src/lib/shrink-image";
import { announce } from "#src/lib/ui/announce";

/**
 * Who the person is (ADR 0061): their image, their name and their address. The address asks the
 * current password again, so that a session left open on a shared screen cannot move the account.
 */
export function ProfileSection() {
  const { t } = useTranslation("accounts");
  const account = useReadSession().data?.account;
  if (!account) return null;
  return (
    <Section title={t("profile.title")}>
      <p className="px-4 py-3 text-sm text-muted-foreground">{t("profile.hint")}</p>
      <AvatarRow />
      <EditableRow label={t("profile.name.label")} value={account.name}>
        {(close) => <NameForm name={account.name} close={close} />}
      </EditableRow>
      <EditableRow label={t("profile.email.label")} value={account.email}>
        {(close) => (
          <EmailForm email={account.email} hasPassword={account.hasPassword} close={close} />
        )}
      </EditableRow>
      <EditableRow
        label={t("password.title")}
        value={account.hasPassword ? "••••••••••" : t("password.none")}
        action={account.hasPassword ? undefined : t("password.saveNew")}
      >
        {(close) => <PasswordForm hasPassword={account.hasPassword} close={close} />}
      </EditableRow>
    </Section>
  );
}

function AvatarRow() {
  const github = useGithubEnabled();
  const { t } = useTranslation("accounts");
  const queryClient = useQueryClient();
  const account = useReadSession().data?.account;
  const set = useSetAvatar();
  const remove = useRemoveAvatar();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();
  const reload = () => queryClient.invalidateQueries({ queryKey: getReadSessionQueryKey() });
  if (!account) return null;

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // The same file chosen twice must still fire the change.
    event.target.value = "";
    if (!file) return;
    setProblem(undefined);
    let image;
    try {
      image = await shrinkImage(file);
    } catch {
      setProblem(t("profile.avatar.unreadable"));
      return;
    }
    set.mutate(
      { data: image },
      {
        onSuccess: () => {
          announce(t("profile.avatar.saved"));
          void reload();
        },
        onError: (error) =>
          setProblem(
            t("profile.avatar.failed", { reason: errorMessage(error as unknown as Error) }),
          ),
      },
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
      <Avatar name={account.name} url={account.avatarUrl} size="lg" />
      <div className="min-w-0 grow basis-56">
        <div className="text-sm font-medium">{t("profile.avatar.label")}</div>
        <p className="text-xs text-muted-foreground">
          {t(github ? "profile.avatar.hintGithub" : "profile.avatar.hint")}
        </p>
        {problem && (
          <div className="mt-1">
            <FormError message={problem} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(event) => void choose(event)}
        />
        <Button variant="outline" disabled={set.isPending} onClick={() => input.current?.click()}>
          {t("profile.avatar.choose")}
        </Button>
        {account.avatarUrl && (
          <Button
            variant="ghost"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(undefined, {
                onSuccess: () => {
                  announce(t("profile.avatar.removed"));
                  void reload();
                },
                onError: (error) =>
                  setProblem(
                    t("profile.avatar.failed", { reason: errorMessage(error as unknown as Error) }),
                  ),
              })
            }
          >
            {t("profile.avatar.remove")}
          </Button>
        )}
      </div>
    </div>
  );
}

function NameForm({ name, close }: { name: string; close: () => void }) {
  const { t } = useTranslation("accounts");
  const queryClient = useQueryClient();
  const update = useUpdateProfile();
  const form = useAppForm({
    defaultValues: { name },
    validators: { onSubmit: profileSchema },
    onSubmit: async ({ value }) => {
      await update.mutateAsync({ data: value });
      announce(t("profile.name.saved"));
      await queryClient.invalidateQueries({ queryKey: getReadSessionQueryKey() });
      close();
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        <form.AppField name="name">
          {(field) => <field.TextField label={t("profile.name.label")} autoComplete="name" />}
        </form.AppField>
        <RowActions
          close={close}
          save={<form.SubmitButton>{t("profile.name.save")}</form.SubmitButton>}
        />
      </form.Form>
    </form.AppForm>
  );
}

function EmailForm({
  email,
  hasPassword,
  close,
}: {
  email: string;
  hasPassword: boolean;
  close: () => void;
}) {
  const { t } = useTranslation("accounts");
  const queryClient = useQueryClient();
  const change = useChangeEmail();
  const form = useAppForm({
    defaultValues: { email, currentPassword: "" },
    validators: {
      onSubmit: z.object({
        email: z.email(),
        currentPassword: hasPassword ? z.string().min(1).max(PASSWORD_MAX) : z.string(),
      }),
    },
    onSubmit: async ({ value }) => {
      await change.mutateAsync({
        data: {
          email: value.email,
          ...(hasPassword ? { currentPassword: value.currentPassword } : {}),
        },
      });
      announce(t("profile.email.saved"));
      await queryClient.invalidateQueries({ queryKey: getReadSessionQueryKey() });
      close();
    },
  });
  return (
    <>
      <form.AppForm>
        <form.Form>
          <form.AppField name="email">
            {(field) => (
              <field.TextField label={t("profile.email.label")} type="email" autoComplete="email" />
            )}
          </form.AppField>
          {hasPassword && (
            <form.AppField name="currentPassword">
              {(field) => (
                <field.TextField
                  label={t("profile.email.current")}
                  description={t("profile.email.currentHint")}
                  type="password"
                  autoComplete="current-password"
                />
              )}
            </form.AppField>
          )}
          <RowActions
            close={close}
            save={<form.SubmitButton>{t("profile.email.save")}</form.SubmitButton>}
          />
        </form.Form>
      </form.AppForm>
    </>
  );
}
