import type { ToolUpdate, ToolVersion } from "@repo/schemas";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getReadToolUpdateQueryKey,
  useReadSession,
  useReadToolUpdate,
  useStartToolUpdate,
} from "#src/api/generated/api";
import { FormError } from "#src/components/form";
import { guideLink } from "#src/components/guide/guide";
import { Setting } from "#src/components/settings-rows";
import { Time } from "#src/components/time";
import { Button } from "#src/components/ui/button";
import { sentenceLink } from "#src/components/ui/text-link";

const STEPS = {
  pulling: "version.update.steps.pulling",
  stopping: "version.update.steps.stopping",
  backing_up: "version.update.steps.backing_up",
  replacing: "version.update.steps.replacing",
  checking: "version.update.steps.checking",
} as const;

const OUTCOMES = {
  up_to_date: "version.update.outcomes.up_to_date",
  updated: "version.update.outcomes.updated",
  rolled_back: "version.update.outcomes.rolled_back",
  failed: "version.update.outcomes.failed",
  broken: "version.update.outcomes.broken",
} as const;

/** How often the update is asked after while it runs, or while the tool is back from a restart. */
const WHILE_RUNNING_MS = 3000;
const RECENT_MS = 24 * 60 * 60 * 1000;

/**
 * The update button (ADR 0046): where the updater of the instance says it can, an admin replaces
 * the tool by its newer image, and the section says where the update is. The API goes down while
 * the tool is replaced: the question goes on until the tool answers again, and then says how it
 * ended.
 */
export function UpdateSection({ version }: { version: ToolVersion }) {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const admin = useReadSession().data?.account?.role === "admin";
  const [confirming, setConfirming] = useState(false);
  // The clock of the page, read once: what it tells of « a day » need not tick.
  const [openedAt] = useState(() => Date.now());
  // While it runs the tool is replaced and the API goes away: a failed question keeps the last
  // answer (« running »), so the question goes on until the tool answers again, with the end.
  const query = useReadToolUpdate({
    query: {
      refetchInterval: (current) =>
        current.state.data?.state === "running" ? WHILE_RUNNING_MS : false,
      retry: false,
    },
  });
  const start = useStartToolUpdate({
    mutation: {
      onSuccess: (started) => {
        setConfirming(false);
        queryClient.setQueryData(getReadToolUpdateQueryKey(), started);
      },
    },
  });
  const update = query.data;
  if (!update) return null;

  const running = update.state === "running";
  const available = version.check === "available" && version.image !== null;
  // Why there is no button, said on screen: a missing button reads as a bug (R8).
  // An update that runs says where it is, whoever looks: it comes before any missing button.
  const missing = running
    ? undefined
    : update.enabled
      ? !admin
        ? "admin"
        : !available
          ? "nothing"
          : undefined
      : version.version === null
        ? "source"
        : "updater";
  // What the last update said, for a day: then it is old news.
  const ended =
    update.state === "finished" &&
    update.finishedAt !== null &&
    openedAt - Date.parse(update.finishedAt) < RECENT_MS
      ? update
      : undefined;

  return (
    <div className="flex flex-col">
      <Setting
        label={t("version.update.title")}
        hint={<UpdateHint update={update} running={running} missing={missing} />}
      >
        {missing !== undefined ? (
          <span className="text-sm text-muted-foreground">—</span>
        ) : running ? (
          <span role="status" className="text-sm text-muted-foreground">
            {update.step ? t(STEPS[update.step]) : t("version.update.starting")}
          </span>
        ) : confirming ? (
          <div className="flex gap-2">
            <Button disabled={start.isPending} onClick={() => start.mutate()}>
              {t("version.update.confirm")}
            </Button>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              {t("version.update.cancel")}
            </Button>
          </div>
        ) : (
          <Button onClick={() => setConfirming(true)}>{t("version.update.button")}</Button>
        )}
      </Setting>
      {confirming && !running && (
        <p className="px-4 pb-3 text-sm text-muted-foreground">{t("version.update.warning")}</p>
      )}
      {start.isError && (
        <div className="px-4 pb-3">
          <FormError message={t("version.update.failed")} />
        </div>
      )}
      {ended && <Ended update={ended} />}
    </div>
  );
}

type Missing = "source" | "updater" | "admin" | "nothing";

function UpdateHint({
  update,
  running,
  missing,
}: {
  update: ToolUpdate;
  running: boolean;
  missing: Missing | undefined;
}) {
  const { t } = useTranslation("settings");
  if (missing === "updater") {
    return (
      <Trans
        t={t}
        i18nKey="version.update.noButton.updater"
        components={{
          guide: (
            <Link {...guideLink("installation", "from-the-console")} className={sentenceLink} />
          ),
        }}
      />
    );
  }
  if (missing !== undefined) return t(`version.update.noButton.${missing}`);
  if (!update.reachable) return t("version.update.unreachable");
  if (running) return t("version.update.running");
  return t("version.update.hint");
}

/** How the last update ended, in words the maker can act on. */
function Ended({ update }: { update: ToolUpdate }) {
  const { t } = useTranslation("settings");
  if (update.outcome === null) return null;
  const bad =
    update.outcome === "rolled_back" || update.outcome === "failed" || update.outcome === "broken";
  return (
    <div
      role={bad ? "alert" : "status"}
      className="mx-4 mb-3 flex flex-col gap-1 rounded-md border px-3 py-2 text-sm"
    >
      <p>
        {t(OUTCOMES[update.outcome])} {update.finishedAt && <Time value={update.finishedAt} />}
      </p>
      {update.backup && <p>{t("version.update.backup", { backup: update.backup })}</p>}
      {bad && update.detail && <p className="text-muted-foreground">{update.detail}</p>}
    </div>
  );
}
