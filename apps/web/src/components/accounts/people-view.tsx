import { Dialog } from "@base-ui/react/dialog";
import { INVITATION_DAYS, ROLES, type Role } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getListInvitationsQueryKey,
  getListPeopleQueryKey,
  useCreateInvitation,
  useListInvitations,
  useListPeople,
  useReadSession,
  useRemovePerson,
  useRevokeInvitation,
  useSetPersonRole,
} from "#src/api/generated/api";
import type { Person } from "#src/api/generated/api.schemas";
import { CopyButton } from "#src/components/copy-button";
import { errorMessage, FormError } from "#src/components/form";
import { QueryState } from "#src/components/load-state";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { RemoveButton } from "#src/components/ui/icon-button";
import { Input } from "#src/components/ui/input";
import { Select } from "#src/components/ui/select";
import { usePreference } from "#src/lib/preferences";
import { absolute } from "#src/lib/time";

/** The page of the people (ADR 0039): who may sign in and as what, and the links that bring more. */
export function PeopleView() {
  return (
    <div className="flex flex-col gap-8">
      <People />
      <Invite />
      <Pending />
    </div>
  );
}

/** A role as a person reads it. */
function RoleSelect({
  value,
  label,
  onChange,
  disabled,
}: {
  value: Role;
  label: string;
  onChange: (role: Role) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("accounts");
  return (
    <Select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as Role)}
    >
      {ROLES.map((role) => (
        <option key={role} value={role}>
          {t(`roles.${role}`)}
        </option>
      ))}
    </Select>
  );
}

function People() {
  const { t } = useTranslation("accounts");
  const people = useListPeople();
  const me = useReadSession().data?.account;
  const timeZone = usePreference((preferences) => preferences.timeZone);
  const queryClient = useQueryClient();
  const setRole = useSetPersonRole();
  const [failure, setFailure] = useState<string>();
  const [removing, setRemoving] = useState<Person>();
  const reload = () => queryClient.invalidateQueries({ queryKey: getListPeopleQueryKey() });
  return (
    <section aria-labelledby="people-title" className="flex flex-col gap-3">
      <h2 id="people-title" className="text-base font-semibold">
        {t("list")}
      </h2>
      <FormError message={failure} />
      <QueryState query={people} loading={t("loading")} error={t("failed")}>
        {({ people: list }) => (
          <ul className="flex flex-col divide-y rounded-lg border">
            {list.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center gap-3 p-3">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">
                    {person.name}
                    {person.id === me?.id && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        ({t("you")})
                      </span>
                    )}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {person.email} · {t("since", { date: absolute(person.createdAt, timeZone) })}
                  </span>
                </div>
                <RoleSelect
                  value={person.role}
                  label={t("role", { name: person.name })}
                  disabled={setRole.isPending}
                  onChange={(role) => {
                    setFailure(undefined);
                    setRole.mutate(
                      { accountId: person.id, data: { role } },
                      {
                        onSuccess: reload,
                        onError: (error) =>
                          setFailure(
                            t("roleFailed", {
                              name: person.name,
                              reason: errorMessage(error as unknown as Error),
                            }),
                          ),
                      },
                    );
                  }}
                />
                <RemoveButton
                  label={t("remove.label", { name: person.name })}
                  onClick={() => setRemoving(person)}
                />
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      <RemoveDialog
        person={removing}
        onClose={() => setRemoving(undefined)}
        onDone={() => {
          setRemoving(undefined);
          void reload();
        }}
        onFailure={setFailure}
      />
    </section>
  );
}

function RemoveDialog({
  person,
  onClose,
  onDone,
  onFailure,
}: {
  person: Person | undefined;
  onClose: () => void;
  onDone: () => void;
  onFailure: (message: string) => void;
}) {
  const { t } = useTranslation(["accounts", "common"]);
  const remove = useRemovePerson();
  // Kept while it closes, so that its words do not blink out before its fade ends.
  const [last, setLast] = useState<Person>();
  if (person && person !== last) setLast(person);
  const shown = person ?? last;
  return (
    <DialogShell
      alert
      open={person !== undefined}
      onOpenChange={(open) => {
        if (!open && !remove.isPending) onClose();
      }}
      className="flex w-[min(calc(100vw-2rem),28rem)] max-w-none flex-col gap-4 p-5"
    >
      <Dialog.Title className="text-base font-semibold">
        {t("accounts:remove.title", { name: shown?.name })}
      </Dialog.Title>
      <Dialog.Description className="text-sm text-muted-foreground">
        {t("accounts:remove.body", { name: shown?.name })}
      </Dialog.Description>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Dialog.Close render={<Button variant="ghost" />} disabled={remove.isPending}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button
          variant="destructive"
          disabled={remove.isPending}
          onClick={() =>
            person &&
            remove.mutate(
              { accountId: person.id },
              {
                onSuccess: onDone,
                onError: (error) => {
                  onFailure(
                    t("accounts:remove.failed", {
                      name: person.name,
                      reason: errorMessage(error as unknown as Error),
                    }),
                  );
                  onClose();
                },
              },
            )
          }
        >
          {t("accounts:remove.confirm")}
        </Button>
      </div>
    </DialogShell>
  );
}

/** The link of an invitation: shown once, as the API gives it once. */
function Invite() {
  const { t } = useTranslation("accounts");
  const queryClient = useQueryClient();
  const create = useCreateInvitation();
  const [role, setRole] = useState<Role>("developer");
  const [link, setLink] = useState<string>();
  const [failure, setFailure] = useState<string>();
  return (
    <section aria-labelledby="invite-title" className="flex flex-col gap-3">
      <h2 id="invite-title" className="text-base font-semibold">
        {t("invite.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("invite.hint", { days: INVITATION_DAYS })}</p>
      <div className="flex flex-wrap items-center gap-2">
        <RoleSelect value={role} label={t("invite.role")} onChange={setRole} />
        <Button
          disabled={create.isPending}
          onClick={() => {
            setFailure(undefined);
            create.mutate(
              { data: { role } },
              {
                onSuccess: (made) => {
                  setLink(`${location.origin}/invitations/${made.token}`);
                  void queryClient.invalidateQueries({ queryKey: getListInvitationsQueryKey() });
                },
                onError: (error) =>
                  setFailure(
                    t("invite.failed", { reason: errorMessage(error as unknown as Error) }),
                  ),
              },
            );
          }}
        >
          {t("invite.create")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t(`roleHints.${role}`)}</p>
      <FormError message={failure} />
      {link && (
        <div className="flex items-center gap-2">
          <Input
            readOnly
            aria-label={t("invite.link")}
            value={link}
            className="font-mono text-xs"
          />
          <CopyButton value={link} label={t("invite.copy")} />
        </div>
      )}
    </section>
  );
}

function Pending() {
  const { t } = useTranslation("accounts");
  const invitations = useListInvitations();
  const timeZone = usePreference((preferences) => preferences.timeZone);
  const queryClient = useQueryClient();
  const revoke = useRevokeInvitation();
  const [failure, setFailure] = useState<string>();
  return (
    <section aria-labelledby="pending-title" className="flex flex-col gap-3">
      <h2 id="pending-title" className="text-base font-semibold">
        {t("pending.title")}
      </h2>
      <FormError message={failure} />
      <QueryState query={invitations} loading={t("loading")} error={t("failed")}>
        {({ invitations: list }) =>
          list.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("pending.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border">
              {list.map((invitation) => {
                const entry = {
                  role: t(`roles.${invitation.role}`),
                  date: absolute(invitation.expiresAt, timeZone),
                };
                return (
                  <li key={invitation.id} className="flex items-center gap-3 p-3">
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {t("pending.entry", entry)}
                    </span>
                    <RemoveButton
                      label={t("pending.revoke", entry)}
                      disabled={revoke.isPending}
                      onClick={() => {
                        setFailure(undefined);
                        revoke.mutate(
                          { invitationId: invitation.id },
                          {
                            onSuccess: () =>
                              queryClient.invalidateQueries({
                                queryKey: getListInvitationsQueryKey(),
                              }),
                            onError: (error) =>
                              setFailure(
                                t("pending.failed", {
                                  reason: errorMessage(error as unknown as Error),
                                }),
                              ),
                          },
                        );
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}
