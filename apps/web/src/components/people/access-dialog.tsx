import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useSetPersonRole } from "#src/api/generated/api";
import type { Person } from "#src/api/generated/api.schemas";
import { errorMessage, FormError } from "#src/components/form";
import { type Access, AccessFields } from "#src/components/people/access-fields";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { IconButton } from "#src/components/ui/icon-button";

/** « Accès de Grace Hopper »: their role and their projects, saved together. */
export function AccessDialog({
  person,
  onClose,
  onDone,
}: {
  person: Person | undefined;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation(["accounts", "common"]);
  const save = useSetPersonRole();
  // Kept while it closes, so that its words do not blink out before its fade ends.
  const [last, setLast] = useState<Person>();
  const [access, setAccess] = useState<Access>({ role: "reader", projectIds: [] });
  const [failure, setFailure] = useState<string>();
  // Each opening starts from what the person has: what was changed and not saved is forgotten, even
  // for the same person.
  const [shown, setShown] = useState<Person>();
  if (person !== shown) {
    setShown(person);
    if (person) {
      setLast(person);
      setAccess({ role: person.role, projectIds: person.projectIds });
      setFailure(undefined);
    }
  }
  const name = (person ?? last)?.name;
  const send = () => {
    if (!person) {
      return;
    }
    setFailure(undefined);
    save.mutate(
      {
        accountId: person.id,
        // The projects of an admin are every one: theirs of before are left as they were.
        data: access.role === "admin" ? { role: access.role } : access,
      },
      {
        onSuccess: onDone,
        onError: (error) =>
          setFailure(
            t("accounts:access.failed", { name, reason: errorMessage(error as unknown as Error) }),
          ),
      },
    );
  };
  return (
    <DialogShell
      open={person !== undefined}
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
      className="flex max-w-xl flex-col gap-4 p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <Dialog.Title className="min-w-0 text-base font-semibold wrap-anywhere">
          {t("accounts:access.title", { name })}
        </Dialog.Title>
        <Dialog.Close
          disabled={save.isPending}
          render={<IconButton label={t("common:actions.close")} />}
        >
          <X aria-hidden />
        </Dialog.Close>
      </div>
      <AccessFields value={access} disabled={save.isPending} onChange={setAccess} />
      <FormError message={failure} />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Dialog.Close render={<Button variant="ghost" />} disabled={save.isPending}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button disabled={save.isPending} onClick={send}>
          {t("common:actions.save")}
        </Button>
      </div>
    </DialogShell>
  );
}
