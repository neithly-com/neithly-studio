import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getListOpenSessionsQueryKey,
  getReadSessionQueryKey,
  useCloseAllSessions,
  useCloseOpenSession,
  useListOpenSessions,
} from "#src/api/generated/api";
import type { OpenSessionsSessionsItem as SessionInfo } from "#src/api/generated/api.schemas";
import { errorMessage, FormError } from "#src/components/form";
import { QueryState } from "#src/components/load-state";
import { Section } from "#src/components/settings-rows";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { usePreference } from "#src/lib/preferences";
import { announce } from "#src/lib/ui/announce";
import { deviceOf } from "#src/lib/user-agent";

/** The devices signed in to the account (ADR 0061): which, since when, and a way to sign one out. */
export function SessionsSection() {
  const { t } = useTranslation("accounts");
  const queryClient = useQueryClient();
  const query = useListOpenSessions();
  const close = useCloseOpenSession();
  const closeAll = useCloseAllSessions();
  const dates = usePreference((preferences) => preferences.dates);
  const [problem, setProblem] = useState<string>();

  function deviceName(session: SessionInfo) {
    const device = deviceOf(session.userAgent);
    if (!device) return t("sessions.unknown");
    if (device.browser && device.system) return t("sessions.device", device);
    return device.browser
      ? t("sessions.deviceBrowser", { browser: device.browser })
      : t("sessions.deviceSystem", { system: device.system });
  }

  return (
    <Section title={t("sessions.title")}>
      <p className="px-4 py-3 text-sm text-muted-foreground">{t("sessions.hint")}</p>
      <QueryState query={query} loading={t("sessions.loading")} error={t("sessions.failed")}>
        {({ sessions }) => (
          <ul className="divide-y">
            {sessions.map((session) => {
              const device = deviceName(session);
              return (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3"
                >
                  <div className="flex min-w-0 grow basis-56 flex-col">
                    <span className="text-sm font-medium break-words">
                      {device}
                      {session.current && (
                        <span className="ms-2 text-xs font-normal text-muted-foreground">
                          {t("sessions.current")}
                        </span>
                      )}
                    </span>
                    <span className="text-xs break-words text-muted-foreground">
                      <Trans
                        t={t}
                        i18nKey="sessions.opened"
                        context={dates}
                        components={{ date: <Time value={session.createdAt} /> }}
                      />
                      {session.lastUsedAt && (
                        <>
                          {" · "}
                          <Trans
                            t={t}
                            i18nKey="sessions.used"
                            context={dates}
                            components={{ date: <Time value={session.lastUsedAt} /> }}
                          />
                        </>
                      )}
                    </span>
                  </div>
                  {!session.current && (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={t("sessions.close", { device })}
                      disabled={close.isPending}
                      onClick={() =>
                        close.mutate(
                          { sessionId: session.id },
                          {
                            onSuccess: () => {
                              setProblem(undefined);
                              announce(t("sessions.closed"));
                              void queryClient.invalidateQueries({
                                queryKey: getListOpenSessionsQueryKey(),
                              });
                            },
                            onError: (error) =>
                              setProblem(
                                t("sessions.closeFailed", {
                                  reason: errorMessage(error as unknown as Error),
                                }),
                              ),
                          },
                        )
                      }
                    >
                      {t("sessions.close", { device })}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </QueryState>
      <div className="flex flex-col gap-2 px-4 py-3">
        <FormError message={problem} />
        <Button
          variant="outline"
          className="self-start"
          disabled={closeAll.isPending}
          onClick={() =>
            closeAll.mutate(undefined, {
              onSuccess: () => {
                announce(t("sessions.closedAll"));
                // Signed out too: the session is read again, and the sign-in shows.
                void queryClient.invalidateQueries({ queryKey: getReadSessionQueryKey() });
              },
              onError: (error) =>
                setProblem(
                  t("sessions.closeFailed", { reason: errorMessage(error as unknown as Error) }),
                ),
            })
          }
        >
          {t("sessions.closeAll")}
        </Button>
      </div>
    </Section>
  );
}
