import { Dialog } from "@base-ui/react/dialog";
import { USERS_TYPE } from "@repo/element-index";
import { Puzzle, Table2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { TableTypesTypesItem } from "#src/api/generated/api.schemas";
import { ConfirmActions, ConfirmHeading, Consequences } from "#src/components/confirmation";
import { FoldLines } from "#src/components/fold-list";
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
  const { t } = useTranslation(["tableTypes", "common"]);
  const extensions = listOf(type.asked.map(({ extension }) => extension.name));
  return (
    <DialogShell
      alert
      open={open}
      onOpenChange={onOpenChange}
      className="flex w-[min(calc(100vw-2rem),30rem)] flex-col gap-4 p-5"
    >
      <ConfirmHeading
        plain
        title={t(changes ? "leave.titleChange" : "leave.title", { type: typeLabel(type) })}
        target={table}
      />
      <Consequences>
        <FoldLines
          items={[
            {
              key: "extensions",
              icon: Puzzle,
              name: extensions,
              note: t(type.type === USERS_TYPE ? "leave.users" : "leave.other", {
                count: type.asked.length,
              }),
              tag: t(type.type === USERS_TYPE ? "leave.usersTag" : "leave.otherTag"),
            },
            { key: "table", icon: Table2, name: t("leave.kept"), tag: t("leave.keptTag") },
          ]}
        />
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
