import { Dialog } from "@base-ui/react/dialog";
import { Link2, ShieldAlert, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation, Trans } from "react-i18next";

import { ConfirmActions, ConfirmHeading, Consequences } from "#src/components/confirmation";
import { type Pointing, pointingSaid, refuses } from "#src/components/database/pointing-rows";
import { type FoldGroup, type FoldItem, FoldList } from "#src/components/fold-list";
import { FormError } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";

/**
 * The red of a destructive button on a dialog, a little lighter in the dark theme, as the other
 * deletions have it: on the surface of a dialog, the usual tint leaves its text at 4.49:1.
 */
const onDialog = "dark:bg-destructive/15 dark:hover:bg-destructive/25";

/** The keys a dialog names before « et N autres ». */
const NAMED = 5;

/**
 * « Supprimer N lignes » of a table, asked once: the rows go from the base of the environment, and
 * nothing brings them back. Each is named by its key, the first few. The rows of other tables
 * that point at them are counted, and what the deletion does to them is said (J10).
 */
export function DeleteRowsDialog({
  table,
  environment,
  keys,
  pointing,
  open,
  onOpenChange,
  onDelete,
  onShow,
}: {
  table: string;
  /** The name of the environment, whose base loses them. */
  environment: string;
  /** The keys of the rows, as said to a person. */
  keys: readonly string[];
  /** The rows that point at them, per key; undefined while they are counted. */
  pointing: readonly Pointing[] | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Settles once they are deleted, or rejects with what to say. */
  onDelete: () => Promise<void>;
  /** Shows the rows that point at the one deleted, in their table. */
  onShow: (pointing: Pointing) => void;
}) {
  const { t } = useTranslation(["database", "common"]);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFailure(undefined);
  }
  const count = keys.length;

  const confirm = async () => {
    setSending(true);
    setFailure(undefined);
    try {
      await onDelete();
      onOpenChange(false);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setSending(false);
    }
  };

  const named = keys.slice(0, NAMED).join(", ");
  const line = (item: Pointing): FoldItem => ({
    key: `${item.table}:${item.columns.join(",")}`,
    name: item.table,
    code: true,
    note: pointingSaid(item, count),
    alert: refuses(item),
    end:
      item.value === undefined
        ? undefined
        : () => (
            <button
              type="button"
              aria-label={t("delete.show", { count: item.count })}
              className="shrink-0 rounded-sm px-2 text-sm hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              onClick={() => onShow(item)}
            >
              {t("delete.seeShort")}
            </button>
          ),
  });
  const groups = (found: readonly Pointing[]): FoldGroup[] => {
    const goes = found.filter((item) => item.onDelete === "cascade");
    const changes = found.filter((item) => item.onDelete !== "cascade" && !refuses(item));
    return [
      {
        id: "deleted",
        label: t("delete.groupDeleted"),
        icon: Trash2,
        color: "red",
        count: String(count + goes.reduce((sum, item) => sum + item.count, 0)),
        items: [
          {
            key: "rows",
            name: table,
            code: true,
            note: count > NAMED ? `${named} ${t("delete.more", { count: count - NAMED })}` : named,
          },
          ...goes.map(line),
        ],
      },
      {
        id: "changed",
        label: t("delete.groupChanged"),
        icon: Link2,
        color: "amber",
        count: String(changes.reduce((sum, item) => sum + item.count, 0)),
        items: changes.map(line),
      },
      {
        id: "refused",
        label: t("delete.groupRefused"),
        icon: ShieldAlert,
        color: "red",
        items: found.filter(refuses).map(line),
      },
    ];
  };

  return (
    <DialogShell
      alert
      open={open}
      onOpenChange={(next) => {
        if (!sending) onOpenChange(next);
      }}
      className="flex w-[min(calc(100vw-2rem),28rem)] flex-col gap-4 p-5"
    >
      <ConfirmHeading
        plain
        title={
          <Trans
            t={t}
            i18nKey="delete.title"
            values={{ count, table }}
            components={{ code: <span className="font-mono" /> }}
          />
        }
      />
      <Consequences>
        <p className="text-sm text-muted-foreground">
          {t("delete.forGood", { count, environment })}
        </p>
        {pointing === undefined ? (
          <p className="text-sm text-muted-foreground">{t("delete.looking", { count })}</p>
        ) : (
          <FoldList groups={groups(pointing)} />
        )}
      </Consequences>
      {failure !== undefined && <FormError message={failure} />}
      <ConfirmActions>
        <Dialog.Close render={<Button variant="ghost" />} disabled={sending}>
          {t("common:actions.cancel")}
        </Dialog.Close>
        <Button
          variant="destructive"
          className={onDialog}
          disabled={sending}
          onClick={() => void confirm()}
        >
          <Trash2 aria-hidden /> {sending ? t("delete.deleting") : t("delete.confirm", { count })}
        </Button>
      </ConfirmActions>
    </DialogShell>
  );
}
