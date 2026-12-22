import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getReadSessionQueryKey,
  useDeleteOwnAccount,
  useReadSession,
} from "#src/api/generated/api";
import { errorMessage, FormError } from "#src/components/form";
import { Section } from "#src/components/settings-rows";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Input } from "#src/components/ui/input";

/**
 * Leaving the tool (ADR 0061): the account, its sessions, passkeys and keys go. The password is
 * asked again. The last admin cannot leave: the API says so, in words the dialog shows.
 */
export function DeleteAccountSection() {
  const { t } = useTranslation(["accounts", "common"]);
  const queryClient = useQueryClient();
  const hasPassword = useReadSession().data?.account?.hasPassword;
  const remove = useDeleteOwnAccount();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string>();
  if (hasPassword === undefined) return null;
  return (
    <Section title={t("accounts:danger.title")}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <p className="min-w-0 grow basis-56 text-sm text-muted-foreground">
          {t("accounts:danger.hint")}
        </p>
        <Button variant="destructive" onClick={() => setOpen(true)}>
          {t("accounts:danger.button")}
        </Button>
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
        <Dialog.Title className="text-base font-semibold">
          {t("accounts:danger.dialogTitle")}
        </Dialog.Title>
        <Dialog.Description className="text-sm text-muted-foreground">
          {t("accounts:danger.dialogBody")}
        </Dialog.Description>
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
        <div className="flex flex-wrap items-center justify-end gap-2">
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
                        reason: errorMessage(error as unknown as Error),
                      }),
                    ),
                },
              )
            }
          >
            {t("accounts:danger.confirm")}
          </Button>
        </div>
      </DialogShell>
    </Section>
  );
}
