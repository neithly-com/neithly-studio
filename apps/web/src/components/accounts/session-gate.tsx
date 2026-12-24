import { firstAccountSchema, PASSWORD_MIN, signInSchema } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, UserRoundPlus } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  createFirstAccount,
  getReadSessionQueryKey,
  signIn,
  useReadSession,
} from "#src/api/generated/api";
import {
  GithubButton,
  GithubNotice,
  useGithubEnabled,
  useGithubResult,
} from "#src/components/accounts/github";
import {
  failureOf,
  passkeysAvailable,
  signInWithAPasskey,
} from "#src/components/accounts/passkeys";
import { useAppForm } from "#src/components/app-form";
import { errorMessage } from "#src/components/form";
import { PageLoadError } from "#src/components/load-state";
import { Button } from "#src/components/ui/button";

/**
 * The console once the browser may use it (ADR 0039): while the tool has no account, the screen
 * of the first one; without a session, the screen to sign in; then the page asked, at the address
 * it had, which never changed. Each screen is alone and centred, with no page title
 * (docs/dev/interface.md, a page that waits for a setup).
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation("shell");
  // A 503 is the tool saying its database is down: said at once, with the retry, not after the
  // three silent attempts a network error gets (scenario 17, R3: 4 s of a black page).
  const session = useReadSession({
    query: {
      retry: (failureCount, error) =>
        (error as { status?: number }).status !== 503 && failureCount < 3,
    },
  });
  if (session.data) {
    if (!session.data.accounts) return <FirstAccount />;
    if (!session.data.account) return <SignIn />;
    return children;
  }
  if (session.isError) {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <PageLoadError
          detail={errorMessage(session.error as Error)}
          onRetry={() => session.refetch()}
        >
          {t("account.unreadable")}
        </PageLoadError>
      </main>
    );
  }
  // Nothing while it is read: a screen to sign in shown for a blink, then the page, would startle.
  return null;
}

/** The frame of both screens: an icon, a title and a hint over the form, in the middle. */
export function Screen({
  icon,
  title,
  hint,
  children,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <section aria-labelledby={id} className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center text-balance">
          <span
            aria-hidden
            className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary [&_svg]:size-6"
          >
            {icon}
          </span>
          {/* The heading the layout focuses after a navigation: the one of this screen. */}
          <h1 id={id} tabIndex={-1} className="text-xl font-semibold outline-none">
            {title}
          </h1>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
        {children}
      </section>
    </main>
  );
}

/** Read again: the screen gives way to the page, whose data the session lets it read now. */
function useSignedIn() {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries();
    await queryClient.refetchQueries({ queryKey: getReadSessionQueryKey() });
  };
}

/** The key of what a refusal of the session says, in the language of the console. */
function refusalKeyOf(error: Error & { status?: number }) {
  if (error.status === 401) return "account.signIn.wrong" as const;
  if (error.status === 429) return "account.signIn.tooMany" as const;
  return undefined;
}

function FirstAccount() {
  const { t } = useTranslation("shell");
  const signedIn = useSignedIn();
  const form = useAppForm({
    defaultValues: { name: "", email: "", password: "" },
    validators: { onSubmit: firstAccountSchema },
    onSubmit: async ({ value }) => {
      try {
        await createFirstAccount(firstAccountSchema.parse(value));
      } catch (error) {
        // Someone made it first: the session says so, and the screen to sign in takes the place.
        if ((error as { status?: number }).status !== 409) throw error;
      }
      await signedIn();
    },
  });
  return (
    <Screen
      icon={<UserRoundPlus />}
      title={t("account.first.title")}
      hint={t("account.first.hint")}
    >
      <form.AppForm>
        <form.Form>
          <form.AppField name="name">
            {(field) => <field.TextField label={t("account.name")} autoComplete="name" />}
          </form.AppField>
          <form.AppField name="email">
            {(field) => (
              <field.TextField label={t("account.email")} type="email" autoComplete="email" />
            )}
          </form.AppField>
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label={t("account.password")}
                description={t("account.first.passwordHint", { min: PASSWORD_MIN })}
                type="password"
                autoComplete="new-password"
              />
            )}
          </form.AppField>
          <form.SubmitButton>{t("account.first.create")}</form.SubmitButton>
        </form.Form>
      </form.AppForm>
    </Screen>
  );
}

function SignIn() {
  const { t } = useTranslation("shell");
  const signedIn = useSignedIn();
  const github = useGithubEnabled();
  const githubResult = useGithubResult();
  const form = useAppForm({
    defaultValues: { email: "", password: "" },
    validators: { onSubmit: signInSchema },
    onSubmit: async ({ value }) => {
      try {
        await signIn(signInSchema.parse(value));
      } catch (error) {
        const { status } = error as { status?: number };
        const key = refusalKeyOf(error as Error & { status?: number });
        throw key === undefined ? error : Object.assign(new Error(t(key)), { status });
      }
      await signedIn();
    },
  });
  return (
    <Screen icon={<KeyRound />} title={t("account.signIn.title")} hint={t("account.signIn.hint")}>
      <form.AppForm>
        <form.Form>
          <form.AppField name="email">
            {(field) => (
              <field.TextField label={t("account.email")} type="email" autoComplete="username" />
            )}
          </form.AppField>
          <form.AppField name="password">
            {(field) => (
              <field.TextField
                label={t("account.password")}
                type="password"
                autoComplete="current-password"
              />
            )}
          </form.AppField>
          <form.SubmitButton>{t("account.signIn.submit")}</form.SubmitButton>
        </form.Form>
      </form.AppForm>
      <p className="text-center text-xs text-muted-foreground">{t("account.signIn.forgot")}</p>
      {passkeysAvailable() && <PasskeySignIn onSignedIn={signedIn} />}
      {github && <GithubButton intent="signin">{t("account.signIn.github")}</GithubButton>}
      <GithubNotice result={githubResult} keys="shell:account.githubResults" />
    </Screen>
  );
}

/** The other way in: the browser offers the passkeys it holds for this address, no address typed. */
function PasskeySignIn({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const { t } = useTranslation("shell");
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string>();
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={async () => {
          setProblem(undefined);
          setPending(true);
          try {
            await signInWithAPasskey();
            await onSignedIn();
          } catch (error) {
            const failure = failureOf(error);
            setProblem(
              failure === "cancelled"
                ? t("account.signIn.passkeyCancelled")
                : failure === "unknown"
                  ? t("account.signIn.passkeyUnknown")
                  : t("account.signIn.passkeyFailed"),
            );
          } finally {
            setPending(false);
          }
        }}
      >
        <KeyRound aria-hidden /> {t("account.signIn.passkey")}
      </Button>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
