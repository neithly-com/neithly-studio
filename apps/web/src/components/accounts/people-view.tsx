import { Dialog } from "@base-ui/react/dialog";
import { PASSWORD_RESET_MINUTES } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Pencil, ShieldCheck, UserCog, UserMinus, Users, UserX } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  getListPeopleQueryKey,
  useCreatePasswordReset,
  useDisablePerson,
  useEnablePerson,
  useHandOverAdmin,
  useListPeople,
  useReadSession,
  useRemovePerson,
} from "#src/api/generated/api";
import type { Person } from "#src/api/generated/api.schemas";
import { Avatar } from "#src/components/accounts/avatar";
import { useGithubEnabled } from "#src/components/accounts/github";
import { ConfirmActions, ConfirmHeading, Consequences } from "#src/components/confirmation";
import { FoldLines } from "#src/components/fold-list";
import { errorMessage, FormError } from "#src/components/form";
import { QueryState } from "#src/components/load-state";
import { AccessDialog } from "#src/components/people/access-dialog";
import { PendingInvitations } from "#src/components/people/pending-invitations";
import { type PersonAction, PersonMenu } from "#src/components/people/person-menu";
import { ProjectChips, RoleBadge } from "#src/components/people/project-chips";
import { openRowMenu } from "#src/components/runs/run-row-menu";
import { SecretOnce } from "#src/components/secret-once";
import { Section } from "#src/components/settings-rows";
import { Button } from "#src/components/ui/button";
import { Checkbox } from "#src/components/ui/checkbox";
import { CutText } from "#src/components/ui/cut-text";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { IconButton } from "#src/components/ui/icon-button";
import { formatCount } from "#src/lib/format";

/** The tab of the people (ADR 0039): who may sign in and as what, and the links that bring more. */
export function PeopleView() {
  return (
    <div className="flex flex-col gap-6">
      <People />
      <PendingInvitations />
    </div>
  );
}

/** The members: what each sees and may do. An admin acts on the others, never on their own row. */
function People() {
  const { t } = useTranslation("accounts");
  const people = useListPeople();
  const me = useReadSession().data?.account;
  const queryClient = useQueryClient();
  const [failure, setFailure] = useState<string>();
  const [acting, setActing] = useState<{ action: PersonAction | "access"; person: Person }>();
  const enable = useEnablePerson();
  const count = people.data?.people.length ?? 0;
  const reload = () => queryClient.invalidateQueries({ queryKey: getListPeopleQueryKey() });
  const during = (action: PersonAction | "access") =>
    acting?.action === action ? acting.person : undefined;
  const close = () => setActing(undefined);
  const done = () => {
    close();
    void reload();
  };
  const act = (action: PersonAction | "access", person: Person) => {
    setFailure(undefined);
    // Nothing is lost by it: no question asked.
    if (action === "enable") {
      enable.mutate(
        { accountId: person.id },
        {
          onSuccess: reload,
          onError: (error) =>
            setFailure(
              t("manage.enable.failed", {
                name: person.name,
                reason: errorMessage(error),
              }),
            ),
        },
      );
      return;
    }
    setActing({ action, person });
  };
  return (
    // The card and its dialogs: the gap of the page does not count what is closed.
    <div>
      <Section title={count > 0 ? t("listCount", { number: formatCount(count) }) : t("list")}>
        {failure && (
          <div className="px-4 py-3">
            <FormError message={failure} />
          </div>
        )}
        <QueryState query={people} loading={t("loading")} error={t("failed")}>
          {({ people: list }) => (
            <ul className="flex flex-col divide-y">
              {list.map((person) => (
                <PersonRow
                  key={person.id}
                  person={person}
                  you={person.id === me?.id}
                  onAction={(action) => act(action, person)}
                />
              ))}
            </ul>
          )}
        </QueryState>
      </Section>
      <AccessDialog person={during("access")} onClose={close} onDone={done} />
      <ResetDialog person={during("reset")} onClose={close} />
      <ConfirmDialog
        person={during("disable")}
        keys="manage.disable"
        onClose={close}
        onDone={done}
        onFailure={setFailure}
      />
      <ConfirmDialog
        person={during("handOver")}
        keys="manage.handOver"
        onClose={close}
        onDone={done}
        onFailure={setFailure}
      />
      <RemoveDialog
        person={during("remove")}
        onClose={close}
        onDone={done}
        onFailure={setFailure}
      />
    </div>
  );
}

function PersonRow({
  person,
  you,
  onAction,
}: {
  person: Person;
  you: boolean;
  onAction: (action: PersonAction | "access") => void;
}) {
  const { t } = useTranslation("accounts");
  return (
    <li
      // On a phone the projects go under the name, and the role beside the address.
      className="grid min-h-15 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[auto_minmax(0,11.5rem)_minmax(0,1fr)_6rem_4rem]"
      {...(you ? {} : { onContextMenu: openRowMenu })}
    >
      <Avatar name={person.name} url={person.avatarUrl} />
      <div className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-baseline gap-2">
          {/* Whole on a phone: beside the buttons, a cut name no longer says who it is. */}
          <CutText title={person.name} className="min-w-0 font-medium wrap-anywhere sm:truncate">
            {person.name}
          </CutText>
          {you && <span className="shrink-0 text-xs text-muted-foreground">({t("you")})</span>}
          {person.disabled && (
            <span className="shrink-0 text-xs text-destructive">{t("manage.disabled")}</span>
          )}
        </span>
        <span className="flex min-w-0 flex-wrap gap-x-1 text-xs text-muted-foreground">
          <CutText title={person.email} className="min-w-0 wrap-anywhere sm:truncate">
            {person.email}
          </CutText>
          <span className="shrink-0 sm:hidden">· {t(`roles.${person.role}`)}</span>
        </span>
      </div>
      <div className="col-start-2 col-end-4 row-start-2 flex min-w-0 flex-wrap items-center gap-1.5 sm:col-auto sm:row-auto">
        <ProjectChips role={person.role} projectIds={person.projectIds} max={2} />
      </div>
      <RoleBadge role={person.role} className="hidden justify-self-start sm:block" />
      <div className="col-start-3 row-start-1 flex justify-end gap-1 sm:col-auto sm:row-auto">
        {!you && (
          <>
            <IconButton
              size="icon-sm"
              label={t("access.edit", { name: person.name })}
              onClick={() => onAction("access")}
            >
              <Pencil aria-hidden />
            </IconButton>
            <PersonMenu person={person} onAction={onAction} />
          </>
        )}
      </div>
    </li>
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
  const { t } = useTranslation(["accounts", "common", "shell"]);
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
      <ConfirmHeading
        plain
        title={t("accounts:remove.title", { name: shown?.name })}
        target={shown?.email}
      />
      <Consequences>
        <FoldLines
          items={[
            {
              key: "access",
              icon: LogOut,
              name: t("accounts:remove.access.name"),
              note: t("accounts:remove.access.note"),
              tag: t("accounts:remove.access.tag"),
            },
            {
              key: "kept",
              icon: ShieldCheck,
              name: t("accounts:remove.kept.name"),
              tag: t("accounts:remove.kept.tag"),
            },
          ]}
        />
      </Consequences>
      <ConfirmActions>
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
                      reason: errorMessage(error),
                    }),
                  );
                  onClose();
                },
              },
            )
          }
        >
          <UserMinus aria-hidden />
          {t("accounts:remove.confirm")}
        </Button>
      </ConfirmActions>
    </DialogShell>
  );
}

/**
 * The link that resets the password of a person (ADR 0061): made on a click, shown once. The box
 * can also stop their current password at once, for an account that may be in other hands.
 */
function ResetDialog({ person, onClose }: { person: Person | undefined; onClose: () => void }) {
  const { t } = useTranslation(["accounts", "common"]);
  const make = useCreatePasswordReset();
  const [force, setForce] = useState(false);
  const [link, setLink] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [last, setLast] = useState<Person>();
  // Each opening starts again, even for the same person: a link is shown once.
  const [opened, setOpened] = useState<Person>();
  if (person !== opened) {
    setOpened(person);
    if (person) {
      setLast(person);
      setForce(false);
      setLink(undefined);
      setFailure(undefined);
    }
  }
  const shown = person ?? last;
  return (
    <DialogShell
      open={person !== undefined}
      onOpenChange={(open) => {
        if (!open && !make.isPending) onClose();
      }}
      className="flex w-[min(calc(100vw-2rem),30rem)] max-w-none flex-col gap-4 p-5"
    >
      <Dialog.Title className="text-base font-semibold">
        {t("accounts:manage.reset.title", { name: shown?.name })}
      </Dialog.Title>
      <Dialog.Description className="text-sm text-muted-foreground">
        {t("accounts:manage.reset.body", {
          name: shown?.name,
          minutes: PASSWORD_RESET_MINUTES,
        })}
      </Dialog.Description>
      {link ? (
        <SecretOnce
          title={t("accounts:manage.reset.shownOnce")}
          value={link}
          valueLabel={t("accounts:manage.reset.link")}
          copyLabel={t("accounts:manage.reset.copy")}
          onClose={onClose}
        />
      ) : (
        <>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={force}
              onChange={(event) => setForce(event.target.checked)}
            />
            <span className="flex flex-col">
              <span>{t("accounts:manage.reset.force", { name: shown?.name })}</span>
              <span className="text-xs text-muted-foreground">
                {t("accounts:manage.reset.forceHint")}
              </span>
            </span>
          </label>
          <FormError message={failure} />
          <DialogActions>
            <Dialog.Close render={<Button variant="ghost" />} disabled={make.isPending}>
              {t("common:actions.cancel")}
            </Dialog.Close>
            <Button
              disabled={make.isPending}
              onClick={() =>
                person &&
                make.mutate(
                  { accountId: person.id, data: { force } },
                  {
                    onSuccess: (made) =>
                      setLink(`${location.origin}/password-resets/${made.token}`),
                    onError: (error) =>
                      setFailure(
                        t("accounts:manage.reset.failed", {
                          reason: errorMessage(error),
                        }),
                      ),
                  },
                )
              }
            >
              {t("accounts:manage.reset.make")}
            </Button>
          </DialogActions>
        </>
      )}
    </DialogShell>
  );
}

/** A question before disabling an account or handing the admin role over: the API does the rest. */
function ConfirmDialog({
  person,
  keys,
  onClose,
  onDone,
  onFailure,
}: {
  person: Person | undefined;
  keys: "manage.disable" | "manage.handOver";
  onClose: () => void;
  onDone: () => void;
  onFailure: (message: string) => void;
}) {
  const { t } = useTranslation(["accounts", "common", "shell"]);
  const github = useGithubEnabled();
  const disable = useDisablePerson();
  const handOver = useHandOverAdmin();
  const action = keys === "manage.disable" ? disable : handOver;
  const [last, setLast] = useState<Person>();
  if (person && person !== last) setLast(person);
  const shown = person ?? last;
  return (
    <DialogShell
      alert
      open={person !== undefined}
      onOpenChange={(open) => {
        if (!open && !action.isPending) onClose();
      }}
      className="flex w-[min(calc(100vw-2rem),28rem)] max-w-none flex-col gap-4 p-5"
    >
      <ConfirmHeading
        plain
        title={t(`accounts:${keys}.title`, { name: shown?.name })}
        target={shown?.email}
      />
      <Consequences>
        {keys === "manage.disable" ? (
          <FoldLines
            items={[
              {
                key: "signIn",
                icon: LogOut,
                name: t("accounts:manage.disable.signIn.name"),
                note: t(`accounts:manage.disable.signIn.note${github ? "Github" : ""}`),
                tag: t("accounts:manage.disable.signIn.tag"),
              },
              {
                key: "kept",
                icon: ShieldCheck,
                name: t("accounts:manage.disable.kept.name"),
                tag: t("accounts:manage.disable.kept.tag"),
              },
            ]}
          />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("accounts:manage.handOver.final")}</p>
            <FoldLines
              items={[
                {
                  key: "them",
                  icon: UserCog,
                  name: shown?.name ?? "",
                  tag: t("accounts:manage.handOver.change", {
                    from: t(`accounts:roles.${shown?.role ?? "developer"}`),
                    to: t("accounts:roles.admin"),
                  }),
                },
                {
                  key: "you",
                  icon: Users,
                  name: t("accounts:manage.handOver.you"),
                  tag: t("accounts:manage.handOver.change", {
                    from: t("accounts:roles.admin"),
                    to: t("accounts:roles.developer"),
                  }),
                },
              ]}
            />
          </>
        )}
      </Consequences>
      <ConfirmActions>
        <Dialog.Close render={<Button variant="ghost" />} disabled={action.isPending}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button
          variant={keys === "manage.disable" ? "destructive" : "default"}
          disabled={action.isPending}
          onClick={() =>
            person &&
            action.mutate(
              { accountId: person.id },
              {
                onSuccess: onDone,
                onError: (error) => {
                  onFailure(
                    t(`accounts:${keys}.failed`, {
                      name: person.name,
                      reason: errorMessage(error),
                    }),
                  );
                  onClose();
                },
              },
            )
          }
        >
          {keys === "manage.disable" ? <UserX aria-hidden /> : <UserCog aria-hidden />}
          {t(`accounts:${keys}.confirm`)}
        </Button>
      </ConfirmActions>
    </DialogShell>
  );
}
