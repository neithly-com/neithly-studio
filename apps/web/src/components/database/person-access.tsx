import { Dialog } from "@base-ui/react/dialog";
import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { useChangePersonAccess } from "#src/api/generated/api";
import type { AdminRowsRowsItem, AdminTablesTablesItem } from "#src/api/generated/api.schemas";
import {
  ConfirmActions,
  ConfirmHeading,
  Consequence,
  Consequences,
} from "#src/components/confirmation";
import { ChoiceChips } from "#src/components/database/choice-chips";
import { errorMessage, FormError } from "#src/components/form";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";
import { Field, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { Switch } from "#src/components/ui/switch";
import { statusOf } from "#src/lib/api-error";
import { writeFailure } from "#src/lib/data/data-writes";
import { peopleColumns, personSaid, TOOL_PEOPLE_TABLE } from "#src/lib/data/people-table";
import type { EnvironmentPlace } from "#src/lib/links";

/** The first revision whose admin API changes the access of a person by a route of its own. */
const PEOPLE_REVISION = 26;
/** From this one on it says which table holds the people: any other has none, `auth_users` included. */
const PEOPLE_SAID_REVISION = 30;

/**
 * Whether the access of the people of `table` is changed by that route in this environment. A table
 * of the project has no role the tool writes: with no column that blocks, there is nothing to change.
 */
export const holdsPeople = (table: AdminTablesTablesItem, revision: number) =>
  revision >= PEOPLE_REVISION &&
  (table.people !== undefined || revision < PEOPLE_SAID_REVISION) &&
  (table.name === TOOL_PEOPLE_TABLE || (peopleColumns(table)?.blocked ?? []).length > 0);

/** What the dialog changes of a person. */
interface Access {
  role: string | null;
  blocked: boolean;
}

const accessOf = (table: AdminTablesTablesItem, row: AdminRowsRowsItem): Access => ({
  role: table.name === TOOL_PEOPLE_TABLE && typeof row.role === "string" ? row.role : null,
  blocked: (peopleColumns(table)?.blocked ?? []).some((name) => row[name] === true),
});

/**
 * « Modifier l'accès », under the row of a person where the rows are read only (a protected
 * environment, or one closed to writing): their role, and whether they are blocked, once the name of the environment is typed.
 */
export function PersonAccess({
  ids,
  environment,
  table,
  row,
  onChanged,
}: {
  ids: EnvironmentPlace;
  /** The name of the environment, typed to confirm. */
  environment: string;
  table: AdminTablesTablesItem;
  row: AdminRowsRowsItem;
  /** The row with the access the project wrote. */
  onChanged: (row: AdminRowsRowsItem) => void;
}) {
  const { t } = useTranslation("database");
  const [open, setOpen] = useState(false);
  return (
    <div className="flex justify-end border-t p-3">
      <Button onClick={() => setOpen(true)}>{t("access.open")}</Button>
      <AccessDialog
        ids={ids}
        environment={environment}
        table={table}
        row={row}
        open={open}
        onOpenChange={setOpen}
        onChanged={onChanged}
      />
    </div>
  );
}

function AccessDialog({
  ids,
  environment,
  table,
  row,
  open,
  onOpenChange,
  onChanged,
}: Parameters<typeof PersonAccess>[0] & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation(["database", "common"]);
  const id = useId();
  const now = accessOf(table, row);
  const [next, setNext] = useState(now);
  const [typed, setTyped] = useState("");
  const [failure, setFailure] = useState<string>();
  // Opened again: the person as they are, and nothing typed.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setNext(now);
      setTyped("");
      setFailure(undefined);
    }
  }
  const change = useChangePersonAccess();
  const own = table.name !== TOOL_PEOPLE_TABLE;
  const people = peopleColumns(table);
  // A column `role` of the project says what it wants: the roles of its people are elsewhere.
  const roles = own ? [] : (table.columns.find((column) => column.name === "role")?.values ?? []);
  const roleSaid = (role: string | null) => role ?? t("access.none");
  const changes = {
    ...(next.role !== now.role && { role: next.role }),
    ...(next.blocked !== now.blocked && { blocked: next.blocked }),
  };
  const lines = [
    changes.role !== undefined &&
      t("access.roleBecomes", { before: roleSaid(now.role), after: roleSaid(next.role) }),
    changes.blocked !== undefined && t(changes.blocked ? "access.blocked" : "access.unblocked"),
  ].filter((line) => line !== false);
  const ready = lines.length > 0 && typed === environment && !change.isPending;

  const save = async () => {
    setFailure(undefined);
    try {
      const { role, blocked } = await change.mutateAsync({
        projectId: ids.projectId,
        environmentId: ids.environmentId,
        data: { id: String(row[people?.id ?? "id"]), ...changes },
      });
      onOpenChange(false);
      const written = Object.fromEntries((people?.blocked ?? []).map((name) => [name, blocked]));
      onChanged({ ...row, ...written, ...(!own && { role }) });
    } catch (error) {
      // Refused by the tool, to someone who is no longer an admin.
      setFailure(statusOf(error) === 403 ? errorMessage(error) : writeFailure(error, table));
    }
  };

  return (
    <DialogShell
      open={open}
      onOpenChange={(wanted) => {
        if (!change.isPending) onOpenChange(wanted);
      }}
      className="max-w-[27.5rem] p-5"
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (ready) void save();
        }}
      >
        <ConfirmHeading
          title={t("access.title", { environment })}
          target={people ? personSaid(people, row) : String(row.id)}
          risk="warning"
        />
        {roles.length > 0 && (
          <Field>
            <FieldLabel>{t("access.role")}</FieldLabel>
            <ChoiceChips
              label={t("access.role")}
              value={next.role ?? undefined}
              choices={roles}
              allowNone
              disabled={change.isPending}
              onChange={(role) => setNext({ ...next, role: role === "" ? null : role })}
            />
          </Field>
        )}
        <div className="flex items-center justify-between gap-2">
          <FieldLabel id={`${id}-block`}>{t("access.block")}</FieldLabel>
          <Switch
            aria-labelledby={`${id}-block`}
            checked={next.blocked}
            disabled={change.isPending}
            onCheckedChange={(blocked) => setNext({ ...next, blocked })}
          />
        </div>
        {lines.length > 0 && (
          <Consequences>
            <Consequence tone="warning" title={t("access.when")}>
              {lines.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </Consequence>
          </Consequences>
        )}
        <Field>
          <FieldLabel htmlFor={`${id}-name`}>
            {/* One run of text: the label lays its children out as flex items. */}
            <span>
              <Trans
                t={t}
                i18nKey="access.typeName"
                values={{ name: environment }}
                components={{ strong: <strong className="font-semibold" /> }}
              />
            </span>
          </FieldLabel>
          <Input
            id={`${id}-name`}
            value={typed}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
          />
        </Field>
        {failure !== undefined && <FormError message={failure} />}
        <ConfirmActions>
          <Dialog.Close render={<Button variant="ghost" />} disabled={change.isPending}>
            {t("common:actions.cancel")}
          </Dialog.Close>
          <Button type="submit" disabled={!ready}>
            {change.isPending ? t("row.sending") : t("common:actions.save")}
          </Button>
        </ConfirmActions>
      </form>
    </DialogShell>
  );
}
