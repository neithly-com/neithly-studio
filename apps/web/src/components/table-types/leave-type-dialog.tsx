import { Dialog } from "@base-ui/react/dialog";
import { USERS_TYPE } from "@repo/element-index";
import { useTranslation } from "react-i18next";

import type { TableTypesTypesItem } from "#src/api/generated/api.schemas";
import {
  ConfirmActions,
  ConfirmHeading,
  Consequence,
  Consequences,
} from "#src/components/confirmation";
import { typeLabel } from "#src/components/table-types/table-types";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { listOf } from "#src/lib/format";

/** A type taken off a table that extensions work on, asked once: they stop finding it. */
export function LeaveTypeDialog({
  type,
  table,
  changes,
  open,
  onOpenChange,
  onLeave,
}: {
  type: TableTypesTypesItem;
  table: string;
  /** Another type takes its place. */
  changes: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation(["tableTypes", "common", "shell"]);
  const extensions = listOf(type.asked.map(({ extension }) => extension.name));
  return (
    <DialogShell
      alert
      open={open}
      onOpenChange={onOpenChange}
      className="flex w-[min(calc(100vw-2rem),30rem)] flex-col gap-4 p-5"
    >
      <ConfirmHeading
        risk="warning"
        title={t(changes ? "leave.titleChange" : "leave.title", { type: typeLabel(type) })}
        target={table}
      />
      <Consequences>
        <Consequence tone="warning" title={t("leave.warning")}>
          {t(type.type === USERS_TYPE ? "leave.users" : "leave.other", {
            extensions,
            count: type.asked.length,
          })}
        </Consequence>
        <Consequence tone="kept" title={t("shell:confirmation.kept")}>
          {t("leave.kept")}
        </Consequence>
      </Consequences>
      <ConfirmActions>
        <Dialog.Close render={<Button variant="ghost" />}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button
          onClick={() => {
            onOpenChange(false);
            onLeave();
          }}
        >
          {t(changes ? "leave.confirmChange" : "leave.confirm")}
        </Button>
      </ConfirmActions>
    </DialogShell>
  );
}
