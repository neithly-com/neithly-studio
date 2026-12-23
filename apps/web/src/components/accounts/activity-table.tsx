import { useTranslation } from "react-i18next";

import type { SecurityLogEventsItem as SecurityEvent } from "#src/api/generated/api.schemas";
import { Avatar } from "#src/components/accounts/avatar";
import { useEventSentence } from "#src/components/accounts/security-log";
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
    return (
      <th
        scope="col"
        aria-sort={ariaSort(active, order.direction === "desc")}
        className="h-8 px-3 text-left text-xs font-medium whitespace-nowrap text-muted-foreground"
      >
        <SortButton
          label={t(`activity.columns.${sort}`)}
          direction={active ? (order.direction === "desc" ? "descending" : "ascending") : undefined}
          onClick={() => sortBy(sort)}
        />
      </th>
    );
  };
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{t("activity.table")}</caption>
        <thead className="border-b bg-muted/30">
          <tr>
            {header("when")}
            {header("person")}
            {header("event")}
            {header("actor")}
            <th
              scope="col"
              className="h-8 px-3 text-left text-xs font-medium text-muted-foreground"
            >
              {t("activity.columns.browser")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {events.map((event) => {
            const device = deviceOf(event.userAgent);
            const browser = device && [device.browser, device.system].filter(Boolean).join(" · ");
            return (
              <tr key={event.id} className="h-[30px]">
                <td className="px-3 py-1 whitespace-nowrap text-muted-foreground">
                  <Time value={event.createdAt} />
                </td>
                <td className="px-3 py-1">
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <Avatar
                      size="sm"
                      name={event.accountName ?? event.email}
                      url={event.avatarUrl}
                    />
                    {event.accountName ?? event.email}
                  </span>
                </td>
                <td className="px-3 py-1">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md border px-2 py-0.5 text-xs whitespace-nowrap",
                      TONE[event.kind] ?? NEUTRAL,
                    )}
                  >
                    {sentence(event)}
                  </span>
                </td>
                <td className="px-3 py-1 whitespace-nowrap">
                  {event.actorName ?? <span className="text-muted-foreground">—</span>}
                </td>
                <td className="px-3 py-1 whitespace-nowrap text-muted-foreground">
                  {browser || "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
