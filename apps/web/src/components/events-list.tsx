import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import type { FluxEvent, FluxRow } from "#src/components/flux/graph";
import { Cell, HeadCell, ROW_STATES, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { textLink } from "#src/components/ui/text-link";
import { type EnvironmentPlace, workflowLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/** The three relations of an event to the workflows, in the order a chain reads them. */
const RELATIONS = ["emitters", "listeners", "waiters"] as const;

/**
 * The events of an environment: a table of the common base from 48rem of the page, a row per event; a card per event
 * below, where four columns would not hold.
 */
export function EventsList({
  events,
  place,
  apps,
  selected,
  onOpen,
}: {
  events: FluxEvent[];
  place: EnvironmentPlace;
  /** More than one API: each workflow says which one runs it. */
  apps: boolean;
  /** The event whose drawer is open. */
  selected: string | undefined;
  onOpen: (name: string) => void;
}) {
  const { t } = useTranslation(["events", "common"]);
  return (
    <>
      {/* The cards below take over where four columns would not hold. */}
      <div className="hidden min-w-0 @3xl/page:block">
        {/* The table keeps its name, and the frame, when it overflows, is named the same. */}
        <TableFrame
          label={t("common:nav.events")}
          regionLabel={t("common:nav.events")}
          room="content"
          firstWidth="11rem"
        >
          <thead>
            <tr>
              <HeadCell frozen>{t("event")}</HeadCell>
              {RELATIONS.map((relation) => (
                <HeadCell key={relation} className="whitespace-nowrap">
                  {t(`titles.${relation}`)}
                </HeadCell>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr
                key={event.name}
                data-state={event.name === selected ? "selected" : undefined}
                className={cn("align-top", ROW_STATES)}
              >
                <RowHead>
                  <EventName name={event.name} onOpen={onOpen} />
                  {event.label && (
                    <div className="text-xs text-muted-foreground">{event.label}</div>
                  )}
                </RowHead>
                {RELATIONS.map((relation) => (
                  <Cell key={relation}>
                    <Workflows
                      rows={event[relation]}
                      none={t(`none.${relation}`)}
                      place={place}
                      apps={apps}
                    />
                  </Cell>
                ))}
              </tr>
            ))}
          </tbody>
        </TableFrame>
      </div>
      <ul aria-label={t("common:nav.events")} className="flex flex-col gap-3 @3xl/page:hidden">
        {events.map((event) => (
          <li
            key={event.name}
            aria-label={event.name}
            className="flex flex-col gap-2 rounded-xl border bg-card p-3"
          >
            <div>
              <EventName name={event.name} onOpen={onOpen} wrap />
              {event.label && <p className="text-xs text-muted-foreground">{event.label}</p>}
            </div>
            <dl className="flex flex-col gap-2">
              {RELATIONS.map((relation) => (
                <div key={relation} className="flex flex-col gap-0.5">
                  <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {t(`titles.${relation}`)}
                  </dt>
                  <dd>
                    <Workflows
                      rows={event[relation]}
                      none={t(`none.${relation}`)}
                      place={place}
                      apps={apps}
                    />
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The name of an event, which opens its drawer. */
function EventName({
  name,
  onOpen,
  wrap,
}: {
  name: string;
  onOpen: (name: string) => void;
  /** In a card, a long name breaks inside it; in the table it stays on one line (the frame scrolls). */
  wrap?: boolean;
}) {
  const { t } = useTranslation("events");
  return (
    <button
      type="button"
      aria-label={t("open", { name })}
      onClick={() => onOpen(name)}
      className={cn(
        "hit-area text-left font-mono text-[0.8rem]",
        wrap ? "max-w-full [overflow-wrap:anywhere]" : "whitespace-nowrap",
        textLink,
      )}
    >
      {name}
    </button>
  );
}

/** The workflows of a relation, each a link to its page; a dash when there is none. */
function Workflows({
  rows,
  none,
  place,
  apps,
}: {
  rows: FluxRow[];
  none: string;
  place: EnvironmentPlace;
  apps: boolean;
}) {
  if (rows.length === 0) {
    // A dash to the eye; what it means to a screen reader.
    return (
      <span className="text-muted-foreground">
        <span aria-hidden>—</span>
        <span className="sr-only">{none}</span>
      </span>
    );
  }
  return (
    <ul className="flex flex-col gap-1">
      {rows.map((row) => (
        <li key={row.key} className="flex flex-wrap items-baseline gap-x-1.5">
          <Link {...workflowLink(place, row.slug)} className={cn("hit-area", textLink)}>
            {row.name}
          </Link>
          {apps && <span className="text-xs text-muted-foreground">{row.application.name}</span>}
        </li>
      ))}
    </ul>
  );
}
