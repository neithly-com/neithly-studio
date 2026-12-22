import { useQueryClient } from "@tanstack/react-query";
import { AppWindow, KeyRound, Laptop } from "lucide-react";
import { Fragment, useCallback, useId, useSyncExternalStore } from "react";
import { useTranslation, Trans } from "react-i18next";

import { useReleasesUrl } from "#src/components/desktop-installers";
import { DesktopLocalControl } from "#src/components/desktop-local";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { Shown } from "#src/components/ui/shown";
import { sentenceLink } from "#src/components/ui/text-link";
import { Tooltip } from "#src/components/ui/tooltip";
import { desktopLocal } from "#src/lib/desktop";
import { listOf, listOfNodes } from "#src/lib/format";
import { keepLocalKey, localKey, onLocalKeys } from "#src/lib/local/key";
import { cn } from "#src/lib/utils";

/** An application of Local, at the address its environment names. */
export interface LocalApplication {
  name: string;
  url: string;
}

/**
 * The machine and this browser, linked by a key: what linking Local is, at a glance. Drawn with
 * the icons of the console, in its colours, so that it follows the theme.
 */
export function LinkIllustration({ label }: { label: string }) {
  return (
    <div role="img" aria-label={label} className="flex flex-none items-center gap-2 text-primary">
      <span className="flex size-14 items-center justify-center rounded-2xl border bg-card shadow-sm">
        <Laptop aria-hidden className="size-7" />
      </span>
      <span aria-hidden className="w-6 border-t-2 border-dashed border-primary/50" />
      <span className="flex size-9 items-center justify-center rounded-full border border-primary/40 bg-primary/10">
        <KeyRound aria-hidden className="size-4" />
      </span>
      <span aria-hidden className="w-6 border-t-2 border-dashed border-primary/50" />
      <span className="flex size-14 items-center justify-center rounded-2xl border bg-card shadow-sm">
        <AppWindow aria-hidden className="size-7" />
      </span>
    </div>
  );
}

/** Whether this browser keeps the key of Local, as it changes, here or in another tab. */
export function useLocalKey(projectId: string, environmentId: string) {
  return useSyncExternalStore(onLocalKeys, () => localKey(projectId, environmentId));
}

/**
 * Local on the dashboard (ADR 0020, 0054): it runs in the desktop application, which starts the
 * clone of the project and gives the page its key. Until the page has it, the way to start Local;
 * then where it is read; when nothing answers, what to do. In a browser, where Local is not
 * available, the way to the application.
 */
export function LocalLink({
  projectId,
  environmentId,
  applications,
  unreachable,
  checkedAt,
  onRetry,
}: {
  projectId: string;
  environmentId: string;
  applications: LocalApplication[];
  /** Nothing answers on this machine: the project is not started. */
  unreachable: boolean;
  checkedAt: string | undefined;
  onRetry: () => void;
}) {
  const { t } = useTranslation(["environments", "common"]);
  const releasesUrl = useReleasesUrl();
  const queryClient = useQueryClient();
  const key = useLocalKey(projectId, environmentId);
  const id = useId();
  const local = desktopLocal();
  // Read again with the key it has now: what was read with the one before, or with none, is not
  // shown meanwhile. The relay, told of the key as it changes, already forgot the health it shares.
  const refresh = useCallback(
    () =>
      queryClient.resetQueries({
        predicate: (query) =>
          JSON.stringify(query.queryKey).includes(`/environments/${environmentId}`),
      }),
    [queryClient, environmentId],
  );
  // The key the desktop application read in the clone: kept, and Local read with it.
  const keyFromDesktop = useCallback(
    (given: string) => {
      if (keepLocalKey(projectId, environmentId, given)) void refresh();
    },
    [projectId, environmentId, refresh],
  );

  if (!local) {
    return (
      <section
        aria-labelledby={`${id}-title`}
        className="flex w-full max-w-3xl flex-col items-center gap-3 rounded-xl border bg-card px-6 py-8 text-center text-sm"
      >
        <LinkIllustration label={t("local.illustration")} />
        <h2 id={`${id}-title`} className="text-lg font-semibold">
          {t("local.desktopOnly.title")}
        </h2>
        <p className="max-w-md text-muted-foreground">{t("local.desktopOnly.hint")}</p>
        <a
          href={releasesUrl}
          target="_blank"
          rel="noreferrer"
          className={cn("hit-area w-fit", sentenceLink)}
        >
          {t("local.desktopOnly.action")}
        </a>
      </section>
    );
  }

  if (key === null) {
    return (
      <section
        aria-labelledby={`${id}-title`}
        className="flex w-full max-w-3xl flex-col overflow-hidden rounded-xl border bg-card text-sm"
      >
        <div className="flex flex-col items-center gap-4 border-b bg-muted/30 px-6 py-6 text-center sm:flex-row sm:text-left">
          <LinkIllustration label={t("local.illustration")} />
          <div className="flex flex-col gap-1.5">
            <h2 id={`${id}-title`} className="text-lg font-semibold">
              {t("local.title")}
            </h2>
            <p className="text-muted-foreground">{t("local.hint")}</p>
          </div>
        </div>
        <DesktopLocalControl local={local} projectId={projectId} onKey={keyFromDesktop} />
      </section>
    );
  }

  return (
    <section aria-label={t("local.yours")} className="flex flex-col gap-2 text-sm">
      {/* A project with no application has no address to read or to wait for. */}
      {applications.length > 0 && (
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-muted-foreground">
          <Tooltip
            content={t("local.readAtHint", { addresses: listOf(applications.map((a) => a.url)) })}
          >
            <span>
              <Trans
                t={t}
                i18nKey="local.readAt"
                components={{
                  addresses: (
                    <Shown
                      what={listOfNodes(applications).map((part, index) =>
                        typeof part === "string" ? (
                          <Fragment key={index}>{part}</Fragment>
                        ) : (
                          <code key={part.url} className="font-mono">
                            {part.url}
                          </code>
                        ),
                      )}
                    />
                  ),
                }}
              />
            </span>
          </Tooltip>
        </p>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        <DesktopLocalControl local={local} projectId={projectId} onKey={keyFromDesktop} />
      </div>
      {unreachable && applications.length > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-xl border border-status-waiting/40 bg-status-waiting/10 p-4"
        >
          <p className="font-medium">{t("local.silent")}</p>
          <p>
            <Trans
              t={t}
              i18nKey="local.silentHint"
              components={{
                code: <code className="font-mono" />,
                addresses: (
                  <Shown
                    what={listOfNodes(applications).map((part, index) =>
                      typeof part === "string" ? (
                        <Fragment key={index}>{part}</Fragment>
                      ) : (
                        <code key={part.url} className="font-mono">
                          {new URL(part.url).host}
                        </code>
                      ),
                    )}
                  />
                ),
              }}
            />
            {checkedAt && (
              <>
                {" "}
                <Trans
                  t={t}
                  i18nKey="local.tried"
                  components={{ when: <Time value={checkedAt} /> }}
                />
              </>
            )}
          </p>
          <div>
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t("common:actions.retry")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
