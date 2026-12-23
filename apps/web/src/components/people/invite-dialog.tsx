import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Link as LinkIcon, UserPlus, X } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { getListInvitationsQueryKey, useCreateInvitation } from "#src/api/generated/api";
import type { CreatedInvitation } from "#src/api/generated/api.schemas";
import { errorMessage, FormError } from "#src/components/form";
import { type Access, AccessFields } from "#src/components/people/access-fields";
import { InvitationLink } from "#src/components/people/invitation-link";
import { ProjectChips, RoleBadge } from "#src/components/people/project-chips";
import { Button } from "#src/components/ui/button";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { IconButton } from "#src/components/ui/icon-button";
import { usePreference } from "#src/lib/preferences";
import { absolute } from "#src/lib/time";

const NEW_ACCESS: Access = { role: "developer", projectIds: [] };

/**
 * « Inviter quelqu'un »: a role and projects, then the link that gives them. The link stays in the
 * invitations that wait: closing the dialog loses nothing.
 */
export function InviteButton() {
  const { t } = useTranslation(["accounts", "common"]);
  const queryClient = useQueryClient();
  const create = useCreateInvitation();
  const [open, setOpen] = useState(false);
  const [access, setAccess] = useState(NEW_ACCESS);
  const [made, setMade] = useState<CreatedInvitation>();
  const [failure, setFailure] = useState<string>();

  const start = () => {
    setAccess(NEW_ACCESS);
    setMade(undefined);
    setFailure(undefined);
    setOpen(true);
  };
  // A second click that lands before the button is disabled would make a second link (G45): a ref
  // answers at once, where the pending state of the mutation arrives with the next render.
  const sending = useRef(false);
  const send = () => {
    if (sending.current) return;
    sending.current = true;
    setFailure(undefined);
    create.mutate(
      { data: { role: access.role, projectIds: access.role === "admin" ? [] : access.projectIds } },
      {
        onSettled: () => {
          sending.current = false;
        },
        onSuccess: (invitation) => {
          setMade(invitation);
          void queryClient.invalidateQueries({ queryKey: getListInvitationsQueryKey() });
        },
        onError: (error) =>
          setFailure(
            t("accounts:invite.failed", { reason: errorMessage(error as unknown as Error) }),
          ),
      },
    );
  };

  return (
    <>
      <Button onClick={start}>
        <UserPlus aria-hidden /> {t("accounts:invite.title")}
      </Button>
      <DialogShell
        open={open}
        onOpenChange={(next) => {
          if (!next && !create.isPending) setOpen(false);
        }}
        className="flex max-w-xl flex-col gap-4 p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <Dialog.Title className="text-base font-semibold">
            {made ? t("accounts:invite.ready") : t("accounts:invite.title")}
          </Dialog.Title>
          <Dialog.Close
            disabled={create.isPending}
            render={<IconButton label={t("common:actions.close")} />}
          >
            <X aria-hidden />
          </Dialog.Close>
        </div>
        {made ? (
          <Made invitation={made} />
        ) : (
          <>
            <AccessFields value={access} disabled={create.isPending} onChange={setAccess} />
            <Dialog.Description className="text-sm text-muted-foreground">
              {t(
                access.role === "admin"
                  ? "accounts:invite.hintAdmin"
                  : access.projectIds.length === 0
                    ? "accounts:invite.hintNoProject"
                    : "accounts:invite.hint",
              )}
            </Dialog.Description>
            <FormError message={failure} />
            <DialogActions>
              <Dialog.Close render={<Button variant="ghost" />} disabled={create.isPending}>
                {t("common:actions.cancel")}
              </Dialog.Close>
              <Button disabled={create.isPending} onClick={send}>
                <LinkIcon aria-hidden /> {t("accounts:invite.create")}
              </Button>
            </DialogActions>
          </>
        )}
      </DialogShell>
    </>
  );
}

function Made({ invitation }: { invitation: CreatedInvitation }) {
  const { t } = useTranslation(["accounts", "common"]);
  const timeZone = usePreference((preferences) => preferences.timeZone);
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <RoleBadge role={invitation.role} />
        <ProjectChips role={invitation.role} projectIds={invitation.projectIds} />
      </div>
      <InvitationLink
        token={invitation.token}
        label={t("accounts:invite.copy")}
        variant="default"
      />
      <Dialog.Description className="text-sm text-muted-foreground">
        {t("accounts:invite.until", { date: absolute(invitation.expiresAt, timeZone) })}
      </Dialog.Description>
      <DialogActions>
        <Dialog.Close render={<Button variant="outline" />}>
          {t("common:actions.close")}
        </Dialog.Close>
      </DialogActions>
    </>
  );
}
