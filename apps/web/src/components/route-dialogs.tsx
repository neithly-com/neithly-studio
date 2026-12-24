import { Dialog } from "@base-ui/react/dialog";
import type { ControllerEdit, IndexedTable } from "@repo/element-index";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "#src/components/ui/button";
import { Checkbox } from "#src/components/ui/checkbox";
import { Combobox } from "#src/components/ui/combobox";
import { DialogActions, DialogShell } from "#src/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { RequiredLabel } from "#src/components/ui/required-label";
import { Select } from "#src/components/ui/select";

/** Writes an edit of a controller; what refused it, in the language shown, or nothing. */
export type RouteEdit = (edit: ControllerEdit) => Promise<string | undefined>;

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/** The name the code gives a table: `export const clientsTable`. */
const exportOf = (table: IndexedTable) => table.declaredAs ?? "";

const tableOptions = (tables: readonly IndexedTable[]) =>
  tables
    .filter((table) => exportOf(table) !== "")
    .map((table) => ({
      value: exportOf(table),
      label: table.label ?? table.name ?? exportOf(table),
    }));

/** Shared by the dialogs: sends the edit, keeps the dialog open with the refusal when it fails. */
function useSend(onEdit: RouteEdit, close: () => void) {
  const [refused, setRefused] = useState<string>();
  const [sending, setSending] = useState(false);
  const send = async (event: FormEvent, edit: ControllerEdit) => {
    event.preventDefault();
    setSending(true);
    const why = await onEdit(edit);
    setSending(false);
    setRefused(why);
    if (why === undefined) close();
  };
  return { refused, sending, send, reset: () => setRefused(undefined) };
}

/** « Nouvelle route »: a route of the controller, or the five routes of a table. */
export function NewRouteDialog({
  open,
  onOpenChange,
  tables,
  onEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tables: readonly IndexedTable[];
  onEdit: RouteEdit;
}) {
  const { t } = useTranslation("editor");
  const ids = { method: useId(), path: useId(), table: useId(), crud: useId() };
  const [method, setMethod] = useState<(typeof METHODS)[number]>("GET");
  const [path, setPath] = useState("");
  const [table, setTable] = useState("");
  const [crud, setCrud] = useState(false);
  const { refused, sending, send, reset } = useSend(onEdit, () => onOpenChange(false));
  const named = tables.find((each) => exportOf(each) === table);
  const base = path !== "" ? path : (named?.name ?? "");
  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (sending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
      placement="top"
      className="flex w-[min(calc(100vw-2rem),32rem)] max-w-none flex-col gap-4 p-5"
    >
      <Dialog.Title className="text-base font-semibold">{t("flows.new.title")}</Dialog.Title>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) =>
          void send(event, {
            kind: "route-new",
            method: crud ? "GET" : method,
            path: base.replace(/^\//, ""),
            ...(table === "" ? {} : { table }),
            ...(crud ? { crud } : {}),
          })
        }
      >
        <Field>
          <FieldLabel htmlFor={ids.table}>{t("flows.new.table")}</FieldLabel>
          <Combobox
            id={ids.table}
            options={[{ value: "", label: t("flows.new.noTable") }, ...tableOptions(tables)]}
            value={table}
            onValueChange={(next) => {
              setTable(next);
              if (next === "") setCrud(false);
            }}
          />
        </Field>
        {table !== "" && (
          <label className="flex items-center gap-2 text-sm" htmlFor={ids.crud}>
            <Checkbox
              id={ids.crud}
              checked={crud}
              onChange={(event) => setCrud(event.target.checked)}
            />
            {t("flows.new.crud")}
          </label>
        )}
        {!crud && (
          <Field>
            <FieldLabel htmlFor={ids.method}>{t("flows.new.method")}</FieldLabel>
            <Select
              id={ids.method}
              value={method}
              onChange={(event) => setMethod(event.target.value as typeof method)}
            >
              {METHODS.map((each) => (
                <option key={each} value={each}>
                  {each}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field>
          <RequiredLabel htmlFor={ids.path}>{t("flows.new.path")}</RequiredLabel>
          <Input
            id={ids.path}
            value={path}
            placeholder={named?.name ?? "clients/:id"}
            onChange={(event) => setPath(event.target.value)}
            className="font-mono"
          />
        </Field>
        {refused !== undefined && <FieldError>{refused}</FieldError>}
        <DialogActions className="mt-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("flows.new.cancel")}
          </Button>
          <Button type="submit" disabled={sending || base === ""}>
            {t("flows.new.create")}
          </Button>
        </DialogActions>
      </form>
    </DialogShell>
  );
}

/** « Lire des lignes » added to a route: the table it answers with, and the order of its rows. */
export function ReadRowsDialog({
  open,
  onOpenChange,
  tables,
  route,
  onEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tables: readonly IndexedTable[];
  route: string;
  onEdit: RouteEdit;
}) {
  const { t } = useTranslation("editor");
  const ids = { table: useId(), order: useId() };
  const [table, setTable] = useState("");
  const [order, setOrder] = useState("");
  const { refused, sending, send, reset } = useSend(onEdit, () => onOpenChange(false));
  const chosen = tables.find((each) => exportOf(each) === table);
  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (sending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
      placement="top"
      className="flex w-[min(calc(100vw-2rem),32rem)] max-w-none flex-col gap-4 p-5"
    >
      <Dialog.Title className="text-base font-semibold">{t("flows.read.title")}</Dialog.Title>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) =>
          void send(event, {
            kind: "route-read",
            route,
            table,
            ...(order === "" ? {} : { orderBy: order }),
          })
        }
      >
        <Field>
          <RequiredLabel htmlFor={ids.table}>{t("flows.new.table")}</RequiredLabel>
          <Combobox
            id={ids.table}
            options={tableOptions(tables)}
            value={table}
            onValueChange={(next) => {
              setTable(next);
              setOrder("");
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={ids.order}>{t("flows.read.order")}</FieldLabel>
          <Combobox
            id={ids.order}
            mono
            options={[
              { value: "", label: t("flows.read.noOrder") },
              ...(chosen?.columns ?? []).map((column) => ({ value: column.name })),
            ]}
            value={order}
            onValueChange={setOrder}
          />
        </Field>
        {refused !== undefined && <FieldError>{refused}</FieldError>}
        <DialogActions className="mt-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("flows.new.cancel")}
          </Button>
          <Button type="submit" disabled={sending || table === ""}>
            {t("flows.read.add")}
          </Button>
        </DialogActions>
      </form>
    </DialogShell>
  );
}

/** Asks before a route is taken out of the controller. */
export function RemoveRouteDialog({
  open,
  onOpenChange,
  route,
  onEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  route: string;
  onEdit: RouteEdit;
}) {
  const { t } = useTranslation("editor");
  const { refused, sending, send, reset } = useSend(onEdit, () => onOpenChange(false));
  return (
    <DialogShell
      open={open}
      alert
      onOpenChange={(next) => {
        if (sending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
      className="flex w-[min(calc(100vw-2rem),28rem)] max-w-none flex-col gap-4 p-5"
    >
      <Dialog.Title className="text-base font-semibold">
        {t("flows.remove.title", { route })}
      </Dialog.Title>
      <p className="text-sm text-muted-foreground">{t("flows.remove.text")}</p>
      {refused !== undefined && <FieldError>{refused}</FieldError>}
      <form onSubmit={(event) => void send(event, { kind: "route-remove", route })}>
        <DialogActions className="mt-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("flows.new.cancel")}
          </Button>
          <Button type="submit" variant="destructive" disabled={sending}>
            {t("flows.remove.confirm")}
          </Button>
        </DialogActions>
      </form>
    </DialogShell>
  );
}
