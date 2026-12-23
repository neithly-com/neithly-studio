import { useTranslation } from "react-i18next";

import type { SecurityLogEventsItem as SecurityEvent } from "#src/api/generated/api.schemas";
import { Avatar } from "#src/components/accounts/avatar";
import { Time } from "#src/components/time";
import { deviceOf } from "#src/lib/user-agent";

/** The events whose detail is a role of the tool: said in words, not as its code. */
const ROLE_DETAIL = new Set([
  "role_changed",
  "invitation_created",
  "invitation_revoked",
  "account_created",
]);

/** What an event says, as a sentence: « Rôle changé en Développeur ». */
export function useEventSentence() {
  const { t } = useTranslation("accounts");
  return (event: SecurityEvent) => {
    const key =
      event.kind === "sessions_closed" ? `sessions_closed_${event.detail ?? "one"}` : event.kind;
    const detail =
      ROLE_DETAIL.has(event.kind) && event.detail
        ? t(`roles.${event.detail}` as "roles.admin")
        : event.detail;
    return t(`activity.events.${key}` as "activity.events.sign_in", { detail });
  };
}

/**
 * The events of the security log, newest first: who they happened to (with their image, when the
 * admins read everyone's), what, by whom if an admin did it, from which browser, and when.
 */
export function SecurityLog({
  events,
  showWho = false,
}: {
  events: SecurityEvent[];
  /** The admins read the log of everyone: each line says whose it is. */
  showWho?: boolean;
}) {
  const { t } = useTranslation("accounts");
  if (events.length === 0) {
    return <p className="px-4 py-3 text-sm text-muted-foreground">{t("activity.none")}</p>;
  }
  return (
    <ul className="divide-y">
      {events.map((event) => {
        const key =
          event.kind === "sessions_closed"
            ? `sessions_closed_${event.detail ?? "one"}`
            : event.kind;
        const detail =
          ROLE_DETAIL.has(event.kind) && event.detail
            ? t(`roles.${event.detail}` as "roles.admin")
            : event.detail;
        const device = deviceOf(event.userAgent);
        return (
          <li key={event.id} className="flex items-center gap-3 px-4 py-2.5">
            {showWho && <Avatar name={event.accountName ?? event.email} url={event.avatarUrl} />}
            <div className="flex min-w-0 grow flex-col">
              <span className="text-sm break-words">
                {t(`activity.events.${key}` as "activity.events.sign_in", { detail })}
                {event.actorName && (
                  <span className="text-muted-foreground">
                    {" "}
                    {t("activity.by", { name: event.actorName })}
                  </span>
                )}
              </span>
              {/* Each part after the first one says its own separator. */}
              <span className="text-xs break-words text-muted-foreground">
                {showWho && <>{event.accountName ?? event.email} · </>}
                <Time value={event.createdAt} className="whitespace-normal" />
                {device && <> · {[device.browser, device.system].filter(Boolean).join(" · ")}</>}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
