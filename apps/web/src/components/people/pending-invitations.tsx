import { INVITATION_DAYS } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { Link as LinkIcon, Link2, Link2Off, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getListInvitationsQueryKey,
  useListInvitations,
  useRevokeInvitation,
} from "#src/api/generated/api";
import type { InvitationsInvitationsItem } from "#src/api/generated/api.schemas";
import { ConfirmActions, ConfirmHeading, Consequences } from "#src/components/confirmation";
import { FoldLines } from "#src/components/fold-list";
import { errorMessage, FormError } from "#src/components/form";
import { QueryState } from "#src/components/load-state";
import { InvitationLink } from "#src/components/people/invitation-link";
import { ProjectChips } from "#src/components/people/project-chips";
import { Section } from "#src/components/settings-rows";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { RemoveButton } from "#src/components/ui/icon-button";
import { formatCount } from "#src/lib/format";
import { usePreference } from "#src/lib/preferences";
import { absolute, fromNow } from "#src/lib/time";

/** The links not used yet: what each gives, who made it and when, and the link to give it again. */
export function PendingInvitations() {
  const { t } = useTranslation("accounts");
  const invitations = useListInvitations();
  const queryClient = useQueryClient();
  const revoke = useRevokeInvitation();
  const [failure, setFailure] = useState<string>();
  // The invitation whose revocation is being asked: a link that is gone cannot be given back.
  const [asking, setAsking] = useState<InvitationsInvitationsItem>();
  const count = invitations.data?.invitations.length ?? 0;
  const remove = (invitationId: string) => {
    setFailure(undefined);
    setAsking(undefined);
    revoke.mutate(
      { invitationId },
      {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: getListInvitationsQueryKey() }),
        onError: (error) => setFailure(t("pending.failed", { reason: errorMessage(error) })),
      },
    );
  };
  return (
    <Section
      title={
        count > 0 ? t("pending.titleCount", { number: formatCount(count) }) : t("pending.title")
      }
    >
      <p className="px-4 py-3 text-sm text-muted-foreground">
        {t("pending.hint", { days: INVITATION_DAYS })}
      </p>
      {failure && (
        <div className="px-4 py-3">
          <FormError message={failure} />
        </div>
      )}
      <QueryState query={invitations} loading={t("pending.loading")} error={t("pending.unread")}>
        {({ invitations: list }) =>
          list.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">{t("pending.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {list.map((invitation) => (
                <PendingInvitation
                  key={invitation.id}
                  invitation={invitation}
                  revoking={revoke.isPending}
                  onRevoke={() => setAsking(invitation)}
                />
              ))}
            </ul>
          )
        }
      </QueryState>
      <RevokeDialog
        invitation={asking}
        onClose={() => setAsking(undefined)}
        onConfirm={(invitation) => remove(invitation.id)}
      />
    </Section>
  );
}

function PendingInvitation({
  invitation,
  revoking,
  onRevoke,
}: {
  invitation: InvitationsInvitationsItem;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const { t } = useTranslation("accounts");
  const timeZone = usePreference((preferences) => preferences.timeZone);
  const dates = usePreference((preferences) => preferences.dates);
  const role = t(`roles.${invitation.role}`);
  const made = absolute(invitation.createdAt, timeZone);
  const Icon = invitation.token === null ? Link2Off : LinkIcon;
  return (
    <li className="flex min-w-0 flex-col gap-2.5 px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-muted-foreground [&_svg]:size-4"
        >
          <Icon />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="mr-1 text-sm font-medium">{t("pending.entry", { role })}</span>
            <ProjectChips role={invitation.role} projectIds={invitation.projectIds} />
          </div>
          <span className="text-xs text-muted-foreground">
            <Trans
              t={t}
              i18nKey="pending.made"
              context={dates}
              values={{ name: invitation.createdBy, when: fromNow(invitation.expiresAt) }}
              components={{ date: <Time value={invitation.createdAt} /> }}
            />
          </span>
        </div>
        <RemoveButton
          size="icon-sm"
          label={t("pending.revoke", { role, date: made })}
          disabled={revoking}
          onClick={onRevoke}
        />
      </div>
      {invitation.token === null ? (
        <p className="text-sm text-muted-foreground sm:pl-11">{t("pending.unreadable")}</p>
      ) : (
        <InvitationLink
          token={invitation.token}
          label={t("pending.copy", { role, date: made })}
          className="sm:ml-11"
        />
      )}
    </li>
  );
}

/** The question before a link is revoked: it cannot be made again, only replaced by a new one. */
function RevokeDialog({
  invitation,
  onClose,
  onConfirm,
}: {
  invitation: InvitationsInvitationsItem | undefined;
  onClose: () => void;
  onConfirm: (invitation: InvitationsInvitationsItem) => void;
}) {
  const { t } = useTranslation(["accounts", "common"]);
  // Kept while the dialog closes, so that it does not empty before it fades.
  const [shown, setShown] = useState(invitation);
  if (invitation !== undefined && invitation !== shown) setShown(invitation);
  const role = shown === undefined ? "" : t(`roles.${shown.role}`);
  return (
    <DialogShell
      alert
      open={invitation !== undefined}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      className="flex w-[min(calc(100vw-2rem),30rem)] max-w-none flex-col gap-4 p-5"
    >
      <ConfirmHeading plain title={t("pending.revokeTitle", { role })} />
      <Consequences>
        <FoldLines
          items={[
            {
              key: "link",
              icon: Link2,
              name: t("pending.revokeLink.name"),
              note: t("pending.revokeLink.note"),
              tag: t("pending.revokeLink.tag"),
            },
            {
              key: "stays",
              icon: ShieldCheck,
              name: t("pending.revokeStays.name"),
              tag: t("pending.revokeStays.tag"),
            },
          ]}
        />
      </Consequences>
      <ConfirmActions>
        <Button variant="ghost" onClick={onClose}>
          {t("common:actions.cancel")}
        </Button>
        <Button
          variant="destructive"
          onClick={() => {
            if (shown !== undefined) onConfirm(shown);
          }}
        >
          <Trash2 aria-hidden /> {t("pending.revokeAction")}
        </Button>
      </ConfirmActions>
    </DialogShell>
  );
}
