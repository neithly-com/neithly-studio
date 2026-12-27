import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, Copy, KeyRound, Lock } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getReadPersonExtensionsQueryKey,
  useListProjects,
  useReadPersonExtensions,
} from "#src/api/generated/api";
import type {
  AdminRowsRowsItem,
  AdminTablesTablesItem,
  PersonActionDone,
  PersonExtensions as Read,
} from "#src/api/generated/api.schemas";
import { PersonActionDialog, useSaid } from "#src/components/database/person-action-dialog";
import { ExtensionTag } from "#src/components/extensions/extension-tag";
import { QueryState } from "#src/components/load-state";
import { extensionIdOf } from "#src/components/table-types/table-types";
import { Button } from "#src/components/ui/button";
import { Summary } from "#src/components/ui/disclosure";
import { Input } from "#src/components/ui/input";
import { sentenceLink } from "#src/components/ui/text-link";
import { statusOf } from "#src/lib/api-error";
import { peopleColumns } from "#src/lib/data/people-table";
import { listOf } from "#src/lib/format";
import { type EnvironmentPlace, peopleLink } from "#src/lib/links";
import { useCanWrite, useIsAdmin } from "#src/lib/rights";
import { announce } from "#src/lib/ui/announce";
import { copyAndAnnounce } from "#src/lib/ui/clipboard";

/** The first revision whose admin API says what the extensions know of a person (ADR 0100). */
const EXTENSIONS_REVISION = 31;

type OfExtension = Read["extensions"][number];
/** A card an action was asked from, and its place in the list. */
type Held = { of: OfExtension; at: number };
/** What an action gave to copy. */
type Given = { action: OfExtension["actions"][number]; copy: string };

/** Whether the row of a person of `table` has the side of the extensions. */
export const saysExtensions = (table: AdminTablesTablesItem, revision: number) =>
  revision >= EXTENSIONS_REVISION && peopleColumns(table) !== undefined;

/**
 * The side « Extensions » of the row of a person: what each extension knows of them, and what it
 * can do for them, one card each.
 */
export function PersonExtensions({
  ids,
  table,
  row,
}: {
  ids: EnvironmentPlace;
  table: AdminTablesTablesItem;
  row: AdminRowsRowsItem;
}) {
  const { t } = useTranslation("database");
  const id = String(row[peopleColumns(table)?.id ?? "id"]);
  const query = useReadPersonExtensions(ids.projectId, ids.environmentId, { id });
  // A card an action was asked from stays, even when its API no longer answers as the extensions are
  // read again: it holds a link given once, or the dialog that says the action may have run.
  const [held, setHeld] = useState<Held[]>([]);
  return (
    <QueryState
      query={query}
      loading={t("person.reading")}
      missing={(error) => (statusOf(error) === 404 ? t("person.gone") : undefined)}
    >
      {({ person, extensions, unanswered, admins }) => (
        <>
          {unanswered.length > 0 && (
            <p className="text-sm text-status-waiting">
              {t("person.unanswered", { names: listOf(unanswered), count: unanswered.length })}
            </p>
          )}
          {extensions.length === 0 && unanswered.length === 0 && (
            <p className="text-sm text-muted-foreground">{t("person.none")}</p>
          )}
          {withHeld(extensions, held).map((of, at) => (
            <ExtensionCard
              key={of.extension}
              ids={ids}
              person={{ id: person.id, name: person.name ?? person.id }}
              of={of}
              admins={admins}
              first={at === 0}
              onAsk={() =>
                setHeld([...held.filter((each) => each.of.extension !== of.extension), { of, at }])
              }
            />
          ))}
        </>
      )}
    </QueryState>
  );
}

/** The extensions as they were read, with those held that are no longer among them, each in its place. */
function withHeld(extensions: OfExtension[], held: Held[]) {
  const shown = [...extensions];
  for (const { of, at } of held.toSorted((one, other) => one.at - other.at)) {
    if (!extensions.some(({ extension }) => extension === of.extension)) shown.splice(at, 0, of);
  }
  return shown;
}

function ExtensionCard({
  ids,
  person,
  of,
  admins,
  first,
  onAsk,
}: {
  ids: EnvironmentPlace;
  person: { id: string; name: string };
  of: OfExtension;
  admins: string[];
  /** The first of the list, which starts open. */
  first: boolean;
  onAsk: () => void;
}) {
  const { t } = useTranslation(["database", "common"]);
  const said = useSaid();
  const doneSaid = (result: PersonActionDone) => said(result.status) || t("person.done");
  const canWrite = useCanWrite();
  const admin = useIsAdmin();
  const environment = useListProjects()
    .data?.projects.find(({ id }) => id === ids.projectId)
    ?.environments.find(({ id }) => id === ids.environmentId);
  const queryClient = useQueryClient();
  const lock = useId();
  // The last value given, and whether the dialog being closed gave it: it takes the focus then.
  const copied = useRef<HTMLInputElement>(null);
  const gave = useRef(false);
  const [asked, setAsked] = useState<OfExtension["actions"][number]>();
  const [asking, setAsking] = useState(false);
  // Only as it appears: another one above it later does not fold it over what it shows.
  const [startsOpen] = useState(first);
  // What the last action answered, and every value given to copy: another action takes none away.
  const [done, setDone] = useState<PersonActionDone>();
  const [given, setGiven] = useState<Given[]>([]);
  // One that gave its value is done: run again, it would give another in its place.
  const actions = canWrite
    ? of.actions.filter(({ key }) => !given.some(({ action }) => action.key === key))
    : [];
  const local = environment?.readByBrowser === true;
  // Checked by the server too: only an admin acts there, and nobody in a protected Local.
  const locked = environment?.protected === true && (local || !admin);
  const status = done ? doneSaid(done) : of.failed ? t("person.failed") : said(of.status);
  const detail = done?.detail
    ? said(done.detail)
    : of.failed
      ? t("person.failedDetail")
      : said(of.detail);
  return (
    <details
      open={startsOpen}
      className="group rounded-xl border bg-card text-sm [&[open]>summary]:border-b"
    >
      <Summary className="items-center p-3">
        <ExtensionTag id={extensionIdOf(of.extension)} />
        <span className="min-w-0 flex-1 text-right wrap-anywhere text-muted-foreground">
          {status}
        </span>
      </Summary>
      <div className="flex flex-col items-start gap-3 p-3 empty:hidden">
        {given.map(({ action, copy }) => (
          <div key={action.key} className="flex w-full gap-2">
            <Input
              ref={copied}
              readOnly
              value={copy}
              aria-label={t("person.copyLabel", { action: said(action.name) })}
              className="min-w-0 flex-1 font-mono"
              onFocus={(event) => event.target.select()}
            />
            <Button variant="outline" onClick={() => void copyAndAnnounce(copy)}>
              <Copy aria-hidden />
              {t("common:actions.copy")}
            </Button>
          </div>
        ))}
        {detail !== "" && <p className="wrap-anywhere text-muted-foreground">{detail}</p>}
        {done && !local && <Noted admin={admin} />}
        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {actions.map((action) => (
              <Button
                key={action.key}
                variant="outline"
                size="sm"
                disabled={locked}
                aria-describedby={locked ? lock : undefined}
                className="h-auto min-h-7 whitespace-normal"
                onClick={() => {
                  onAsk();
                  gave.current = false;
                  setAsked(action);
                  setAsking(true);
                }}
              >
                <KeyRound aria-hidden />
                {said(action.name)}
              </Button>
            ))}
          </div>
        )}
        {actions.length > 0 && locked && (
          <p id={lock} className="flex items-start gap-2 text-muted-foreground">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              {local
                ? t("person.protectedLocal", { environment: environment.name })
                : t("person.adminOnly", { environment: environment.name, person: person.name })}
              {admins.length > 0 && ` ${t("person.ask", { names: listOf(admins) })}`}
            </span>
          </p>
        )}
      </div>
      {asked && environment && (
        <PersonActionDialog
          ids={ids}
          environment={environment}
          person={person}
          of={of}
          action={asked}
          open={asking}
          onClose={() => setAsking(false)}
          finalFocus={() => (gave.current && copied.current) || true}
          onDone={(result) => {
            setDone(result);
            const { copy } = result;
            if (copy !== null) {
              gave.current = true;
              setGiven([...given, { action: asked, copy }]);
            }
            announce(doneSaid(result));
          }}
          onSettled={() => {
            void queryClient.invalidateQueries({
              queryKey: getReadPersonExtensionsQueryKey(ids.projectId, ids.environmentId),
            });
          }}
        />
      )}
    </details>
  );
}

/** Where the action is written down: a link for an admin, who alone reads the activity. */
function Noted({ admin }: { admin: boolean }) {
  const { t } = useTranslation("database");
  return (
    <p className="flex items-center gap-2 text-muted-foreground">
      <Check aria-hidden className="size-4 shrink-0" />
      <span>
        {admin ? (
          <Trans
            t={t}
            i18nKey="person.notedLink"
            components={{
              to: <Link {...peopleLink()} search={{ tab: "activity" }} className={sentenceLink} />,
            }}
          />
        ) : (
          t("person.notedPlain")
        )}
      </span>
    </p>
  );
}
