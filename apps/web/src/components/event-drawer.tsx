import { Link } from "@tanstack/react-router";
import { X, Zap } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { FluxEvent, FluxRow } from "#src/components/flux/graph";
import { Button } from "#src/components/ui/button";
import { DrawerEdge, useDrawerWidth } from "#src/components/ui/drawer-edge";
import { textLink } from "#src/components/ui/text-link";
import { type EnvironmentPlace, workflowLink } from "#src/lib/links";
import { cn } from "#src/lib/utils";

const RELATIONS = ["emitters", "listeners", "waiters"] as const;

/**
 * The event chosen in the list, short: what emits it, what it starts and what waits for it, each
 * workflow a link to its page. Over the page, not modal, as the drawer of the Flux: another event
 * swaps it, Escape closes it.
 */
export function EventDrawer({
  event,
  place,
  apps,
  onClose,
}: {
  event: FluxEvent;
  place: EnvironmentPlace;
  /** More than one API: each workflow says which one runs it. */
  apps: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation(["events", "common"]);
  const heading = useRef<HTMLHeadingElement>(null);
  const size = useDrawerWidth("events");
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [event.name]);
  useEffect(() => {
    const close = (key: KeyboardEvent) => {
      if (key.key === "Escape" && !key.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  return (
    <section
      aria-labelledby="event-drawer"
      className="fixed top-(--header-h) right-0 bottom-0 z-20 flex w-[min(var(--pane-w,26rem),calc(100vw-2rem))] flex-col border-l bg-card pr-(--safe-right) pb-(--safe-bottom) shadow-[-16px_0_40px_-8px_var(--pane-shadow)] [--pane-shadow:var(--edge-shadow)] dark:[--pane-shadow:oklch(0_0_0/0.85)]"
      style={size.width === undefined ? undefined : { width: size.width }}
    >
      <DrawerEdge label={t("drawer.width")} size={size} />
      <div className="flex items-start gap-2 border-b p-3">
        <Zap aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
        <h2
          ref={heading}
          id="event-drawer"
          tabIndex={-1}
          className="min-w-0 flex-1 font-mono text-base font-semibold break-all outline-none"
        >
          {event.name}
          {event.label && (
            <span className="block font-sans text-xs font-normal text-muted-foreground">
              {event.label}
            </span>
          )}
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("common:actions.close")}
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3" data-scroll="">
        <dl className="flex flex-col gap-4 text-sm">
          {RELATIONS.map((relation) => (
            <div key={relation} className="flex flex-col gap-1">
              <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {t(`titles.${relation}`)}
              </dt>
              <dd>
                <Rows
                  rows={event[relation]}
                  none={t(`none.${relation}`)}
                  place={place}
                  apps={apps}
                />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Rows({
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
  if (rows.length === 0) return <span className="text-muted-foreground">{none}</span>;
  return (
    <ul className="flex flex-col gap-1">
      {rows.map((row) => (
        <li key={row.key} className="flex flex-wrap items-baseline gap-x-1.5">
          <Link
            {...workflowLink(place, row.slug)}
            className={cn("hit-area font-mono text-[0.8rem]", textLink)}
          >
            {row.slug}
          </Link>
          {apps && <span className="text-xs text-muted-foreground">{row.application.name}</span>}
        </li>
      ))}
    </ul>
  );
}
