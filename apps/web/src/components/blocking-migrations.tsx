import { Dialog } from "@base-ui/react/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { type RefObject, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  getListJobsQueryKey,
  getReadDevQueryKey,
  startMigrations,
  useReadBlockingMigrations,
} from "#src/api/generated/api";
import type { Job } from "#src/api/generated/api.schemas";
import {
  ConfirmActions,
  ConfirmHeading,
  Consequence,
  Consequences,
} from "#src/components/confirmation";
import { Loading } from "#src/components/load-state";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { Button } from "#src/components/ui/button";
import { DialogShell } from "#src/components/ui/dialog";

/**
 * The migration a deploy of Dev stopped on, by its folder, as the step that applies them says it.
 * It goes before the next ones: while the branch has it, no commit reaches Dev, the one that undid
 * the change included (test of 2026-12-15, L6).
 */
export function blockingMigration(job: Job) {
  const step = job.steps.find(({ name }) => name === "migrate");
  return step?.status === "failed"
    ? /^Migration (\S+) failed: /m.exec(step.output)?.[1]
    : undefined;
}

/** The red of a destructive button on a dialog, a little lighter in the dark theme. */
const onDialog = "dark:bg-destructive/15 dark:hover:bg-destructive/25";

/**
 * Removes the migrations that block Dev from its branch, once the person saw which: the one that
 * does not apply and those after it, of which Dev applied none. The tool then writes the one that
 * is missing from the tables as they are. Not when another environment may have applied one.
 */
export function RemoveMigrationsDialog({
  projectId,
  branch,
  environment,
  open,
  onOpenChange,
  finalFocus,
}: {
  projectId: string;
  branch: string;
  /** Dev, whose migrations they are. */
  environment: { id: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation(["checks", "common"]);
  const queryClient = useQueryClient();
  // Read each time it opens: a data repaired, or a deploy since, changes what blocks.
  const blocking = useReadBlockingMigrations(
    projectId,
    { branch },
    { query: { enabled: open, staleTime: 0, gcTime: 0 } },
  );
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setFailure(undefined);
  }
  const { migrations = [], heldBy = null } = blocking.data ?? {};
  const count = migrations.length;
  const removable = count > 0 && heldBy === null;

  const remove = async () => {
    setSending(true);
    setFailure(undefined);
    try {
      await startMigrations(projectId, { branch, remove: migrations });
      onOpenChange(false);
      // The migration written again, the checks and the deploy that follow it.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListJobsQueryKey(projectId) }),
        queryClient.invalidateQueries({
          queryKey: getReadDevQueryKey(projectId, environment.id),
        }),
      ]);
    } catch (error) {
      setFailure(t("blocking.failed", { why: repositoryRefusal(error) }));
    } finally {
      setSending(false);
    }
  };

  return (
    <DialogShell
      alert
      open={open}
      onOpenChange={(next) => {
        if (!sending) onOpenChange(next);
      }}
      finalFocus={finalFocus}
      // Its buttons stay on a low screen: what it says scrolls.
      className="flex max-h-[calc(100dvh-2rem)] w-[min(calc(100vw-2rem),32rem)] flex-col gap-3 p-5"
    >
      <ConfirmHeading
        title={t("blocking.title", { environment: environment.name })}
        risk="warning"
      />
      <Consequences>
        {blocking.isPending ? (
          <Loading>{t("blocking.loading")}</Loading>
        ) : blocking.data === undefined ? (
          <Consequence tone="warning" alert>
            {t("blocking.readFailed", { why: repositoryRefusal(blocking.error) })}
          </Consequence>
        ) : count === 0 ? (
          <Consequence tone="kept">
            {t("blocking.none", { environment: environment.name })}
          </Consequence>
        ) : (
          <>
            <Consequence
              tone={removable ? "lost" : "warning"}
              listLabel={t("blocking.migrations")}
              title={removable ? t("blocking.list", { count }) : undefined}
            >
              {migrations.map((name) => (
                <span key={name} className="font-mono text-xs break-all">
                  {name}
                </span>
              ))}
            </Consequence>
            {removable ? (
              <>
                <Consequence tone="kept">
                  {t("blocking.untouched", { environment: environment.name })}
                </Consequence>
                <Consequence tone="note">{[t("blocking.after"), t("blocking.local")]}</Consequence>
              </>
            ) : (
              <Consequence tone="warning">
                <Trans
                  t={t}
                  i18nKey="blocking.heldBy"
                  values={{ environment: heldBy, dev: environment.name }}
                  components={{ b: <strong className="font-semibold" /> }}
                />
              </Consequence>
            )}
          </>
        )}
      </Consequences>
      {failure !== undefined && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <ConfirmActions>
        <Dialog.Close render={<Button variant="ghost" />} disabled={sending}>
          {removable ? t("common:actions.cancel") : t("common:actions.close")}
        </Dialog.Close>
        {removable && (
          <Button
            variant="destructive"
            className={onDialog}
            disabled={sending}
            onClick={() => void remove()}
          >
            {sending ? t("blocking.removing") : t("blocking.remove", { count })}
          </Button>
        )}
      </ConfirmActions>
    </DialogShell>
  );
}
