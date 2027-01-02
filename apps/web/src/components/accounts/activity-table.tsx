import { useTranslation } from "react-i18next";

import type { SecurityLogEventsItem as SecurityEvent } from "#src/api/generated/api.schemas";
import { Avatar } from "#src/components/accounts/avatar";
import { useEventSentence } from "#src/components/accounts/security-log";
import { Cell, HeadCell } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";
import { Time } from "#src/components/time";
import { ariaSort, SortButton } from "#src/components/ui/sort-header";
import { deviceOf } from "#src/lib/user-agent";
import { cn } from "#src/lib/utils";

export const ACTIVITY_SORTS = ["when", "person", "event", "actor"] as const;
export type ActivitySort = (typeof ACTIVITY_SORTS)[number];
export type ActivityOrder = { sort: ActivitySort; direction: "asc" | "desc" };

/** How loud an event is: the colour of its chip. Said once here, as a status has one everywhere. */
const TONE: Record<string, string> = {
  sign_in: "border-status-completed/30 bg-status-completed/10 text-status-completed",
  account_enabled: "border-status-completed/30 bg-status-completed/10 text-status-completed",
  sign_in_refused: "border-status-failed/30 bg-status-failed/10 text-status-failed",
  account_disabled: "border-status-failed/30 bg-status-failed/10 text-status-failed",
  account_deleted: "border-status-failed/30 bg-status-failed/10 text-status-failed",
  password_reset_forced: "border-status-failed/30 bg-status-failed/10 text-status-failed",
  invitation_created: "border-status-waiting/30 bg-status-waiting/10 text-status-waiting",
  api_key_created: "border-status-waiting/30 bg-status-waiting/10 text-status-waiting",
  role_changed: "border-status-waiting/30 bg-status-waiting/10 text-status-waiting",
  projects_changed: "border-status-waiting/30 bg-status-waiting/10 text-status-waiting",
  admin_handed_over: "border-status-waiting/30 bg-status-waiting/10 text-status-waiting",
};
const HEAD = "h-8 py-0 align-middle text-xs font-medium whitespace-nowrap";
const NEUTRAL = "border-border bg-muted/50 text-foreground";

/**
 * A table of who did what and when, as compact as the runs: one line of 30 px per event, the
 * headers that can sort say so and the order is the server's, which `order` names (a sort of the
 * page read would pass for that of the whole log). It holds no data of its own, so that the
 * activity of a project can take the same table later (issue 1453).
 */
export function ActivityTable({
  events,
  order,
  onOrder,
}: {
  events: readonly SecurityEvent[];
  order: ActivityOrder;
  onOrder: (order: ActivityOrder) => void;
}) {
  const { t } = useTranslation("accounts");
  const sentence = useEventSentence();
  const sortBy = (sort: ActivitySort) =>
    onOrder({
      sort,
      // Again on the same column turns it round; a new one starts with its natural way.
      direction:
        order.sort === sort
          ? order.direction === "asc"
            ? "desc"
            : "asc"
          : sort === "when"
            ? "desc"
            : "asc",
    });
  const header = (sort: ActivitySort) => {
    const active = order.sort === sort;
    const label = t(`activity.columns.${sort}`);
    return (
      <HeadCell aria-sort={ariaSort(active, order.direction === "desc")} className={HEAD}>
        <SortButton
          label={label}
          clampTitle={label}
          direction={ariaSort(active, order.direction === "desc")}
          onClick={() => sortBy(sort)}
        />
      </HeadCell>
    );
  };
  return (
    <TableFrame label={t("activity.table")} room="content" firstWidth="auto">
      <thead>
        <tr>
          {header("when")}
          {header("person")}
          {header("event")}
          {header("actor")}
          <HeadCell className={HEAD}>{t("activity.columns.browser")}</HeadCell>
        </tr>
      </thead>
      <tbody>
        {events.map((event) => {
          const device = deviceOf(event.userAgent);
          const browser = device && [device.browser, device.system].filter(Boolean).join(" · ");
          return (
            <tr key={event.id} className="h-[30px]">
              <Cell className="py-1 whitespace-nowrap text-muted-foreground">
                <Time value={event.createdAt} />
              </Cell>
              <Cell className="py-1">
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <Avatar size="sm" name={event.accountName ?? event.email} url={event.avatarUrl} />
                  {event.accountName ?? event.email}
                </span>
              </Cell>
              <Cell className="py-1">
                <span
                  className={cn(
                    "inline-flex items-center rounded-md border px-2 py-0.5 text-xs whitespace-nowrap",
                    TONE[event.kind] ?? NEUTRAL,
                  )}
                >
                  {sentence(event)}
                </span>
              </Cell>
              <Cell className="py-1 whitespace-nowrap">
                {event.actorName ?? <span className="text-muted-foreground">—</span>}
              </Cell>
              <Cell className="py-1 whitespace-nowrap text-muted-foreground">{browser || "—"}</Cell>
            </tr>
          );
        })}
      </tbody>
    </TableFrame>
  );
}
