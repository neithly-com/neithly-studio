import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import type { FluxEvent, FluxRow } from "#src/components/flux/graph";
import { textLink } from "#src/components/ui/text-link";
import { type EnvironmentPlace, workflowLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

/** The three relations of an event to the workflows, in the order a chain reads them. */
const RELATIONS = ["emitters", "listeners", "waiters"] as const;

/**
 * The events of an environment: a table from 48rem of the page, a row per event; a card per event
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
      {/* `relative`: the hidden label of an empty cell is absolute, and a frame that is not its
          containing block does not clip it, so a cell scrolled out of sight widened the page. */}
      <div className="relative hidden min-w-0 overflow-x-auto rounded-xl border @3xl/page:block">
        <table aria-label={t("common:nav.events")} className="w-full text-sm">
          <thead className="text-left text-xs whitespace-nowrap text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="px-4 py-2 font-medium">
                {t("event")}
              </th>
              {RELATIONS.map((relation) => (
                <th key={relation} scope="col" className="px-3 py-2 font-medium">
                  {t(`titles.${relation}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {events.map((event) => (
              <tr
                key={event.name}
                aria-selected={event.name === selected}
                className="border-b align-top last:border-0 hover:bg-row-hover aria-selected:bg-row-hover"
              >
                <th scope="row" className="min-w-44 px-4 py-2 text-left font-normal">
                  <EventName name={event.name} onOpen={onOpen} />
                  {event.label && (
                    <div className="text-xs text-muted-foreground">{event.label}</div>
                  )}
                </th>
                {RELATIONS.map((relation) => (
                  <td key={relation} className="px-3 py-2">
                    <Workflows
                      rows={event[relation]}
                      none={t(`none.${relation}`)}
                      place={place}
                      apps={apps}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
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
        wrap && "max-w-full [overflow-wrap:anywhere]",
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
