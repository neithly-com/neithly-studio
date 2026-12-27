import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { KeyRound, ShieldCheck, UserX } from "lucide-react";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getReadSessionQueryKey,
  useDeleteOwnAccount,
  useListPeople,
  useReadSession,
} from "#src/api/generated/api";
import { ConfirmActions, ConfirmHeading, Consequences } from "#src/components/confirmation";
import { FoldLines } from "#src/components/fold-list";
import { errorMessage, FormError } from "#src/components/form";
import { Section } from "#src/components/settings-rows";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Input } from "#src/components/ui/input";
import { sentenceLink } from "#src/components/ui/text-link";
import { peopleLink } from "#src/lib/links";

/**
 * Leaving the tool (ADR 0061): the account, its sessions, passkeys and keys go. The password is
 * asked again. The only admin cannot leave: it says why, and where to hand the role over, in place
 * of a button the API would refuse.
 */
export function DeleteAccountSection() {
  const { t } = useTranslation(["accounts", "common", "shell"]);
  const queryClient = useQueryClient();
  const account = useReadSession().data?.account;
  const hasPassword = account?.hasPassword;
  const admin = account?.role === "admin";
  // Counted as the API counts them, those who can sign in. Unread, the button stays: the API
  // answers for itself.
  const people = useListPeople({ query: { enabled: admin } });
  const alone =
    admin &&
    people.data?.people.filter((person) => person.role === "admin" && !person.disabled).length ===
      1;
  const remove = useDeleteOwnAccount();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string>();
  if (hasPassword === undefined) return null;
  return (
    <Section title={t("accounts:danger.title")}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <p className="min-w-0 grow basis-56 text-sm text-muted-foreground">
          {alone ? (
            <Trans
              t={t}
              i18nKey="accounts:danger.onlyAdmin"
              components={{ people: <Link {...peopleLink()} className={sentenceLink} /> }}
            />
          ) : (
            t("accounts:danger.hint")
          )}
        </p>
        {!alone && (
          <Button
            variant="destructive"
            disabled={admin && people.isPending}
            onClick={() => setOpen(true)}
          >
            {t("accounts:danger.button")}
          </Button>
        )}
      </div>
      <DialogShell
        alert
        open={open}
        onOpenChange={(next) => {
          if (!next && !remove.isPending) {
            setOpen(false);
            setPassword("");
            setProblem(undefined);
          }
        }}
        className="flex w-[min(calc(100vw-2rem),28rem)] max-w-none flex-col gap-4 p-5"
      >
        <ConfirmHeading plain title={t("accounts:danger.dialogTitle")} target={account?.email} />
        <Consequences>
          <p className="text-sm text-muted-foreground">{t("accounts:danger.final")}</p>
          <FoldLines
            items={[
              {
                key: "account",
                icon: KeyRound,
                name: t("accounts:danger.lostAccount"),
                tag: t("accounts:danger.lostTag"),
              },
              {
                key: "kept",
                icon: ShieldCheck,
                name: t("accounts:danger.kept"),
                tag: t("accounts:danger.keptTag"),
              },
            ]}
          />
        </Consequences>
        {hasPassword && (
          <Input
            type="password"
            aria-label={t("accounts:danger.password")}
            placeholder={t("accounts:danger.password")}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        )}
        <FormError message={problem} />
        <ConfirmActions>
          <Dialog.Close render={<Button variant="ghost" />} disabled={remove.isPending}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button
            variant="destructive"
            disabled={remove.isPending || (hasPassword && password === "")}
            onClick={() =>
              remove.mutate(
                { data: hasPassword ? { password } : {} },
                {
                  // Signed out by the answer: the session is read again, and the sign-in shows.
                  onSuccess: () =>
                    queryClient.invalidateQueries({ queryKey: getReadSessionQueryKey() }),
                  onError: (error) =>
                    setProblem(
                      t("accounts:danger.failed", {
                        reason: errorMessage(error),
                      }),
                    ),
                },
              )
            }
          >
            <UserX aria-hidden />
            {t("accounts:danger.confirm")}
          </Button>
        </ConfirmActions>
      </DialogShell>
    </Section>
  );
}
