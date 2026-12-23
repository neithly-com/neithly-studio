import { Popover } from "@base-ui/react/popover";
import { GitPullRequestArrow, History } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useFetchRemote } from "#src/components/remote-fetch";
import { Button } from "#src/components/ui/button";
import { PopoverPopup, PopoverRoot } from "#src/components/ui/menu";
import { Tooltip } from "#src/components/ui/tooltip";
import { WritersOnly } from "#src/components/writers-only";

/**
 * The commits pushed to the remote from outside the tool that the branch has not, beside its
 * select: « 2 on remote ». Pressed, it fetches them (Dev deploys again as it does after any
 * fetch). A remote that rewrote the history of the branch says so instead, in red, before a
 * fetch drops the commits of the tool (which the tool keeps). Nothing is shown with no remote,
 * one that does not answer, or while it is read: a hint that never fails the editor, and that
 * only a writer can act on.
 */
export function RemoteAheadBadge({ projectId, branch }: { projectId: string; branch: string }) {
  const { t } = useTranslation(["editor", "common"]);
  const { state, fetching, fetchNow } = useFetchRemote(projectId);
  const item = state.data?.branches.find((each) => each.name === branch);
  if (item === undefined) return null;
  if (item.lost > 0) {
    return (
      <WritersOnly>
        <RewrittenBadge branch={branch} lost={item.lost} fetching={fetching} onFetch={fetchNow} />
      </WritersOnly>
    );
  }
  if (item.ahead === 0) return null;
  return (
    <WritersOnly>
      <Tooltip content={t("branch.onRemoteTip", { branch })}>
        <Button
          variant="outline"
          size="xs"
          disabled={fetching}
          className="shrink-0 gap-1 border-status-waiting/40 text-status-waiting"
          onClick={() => void fetchNow()}
        >
          <GitPullRequestArrow aria-hidden />
          {fetching ? t("branch.fetching") : t("branch.onRemote", { count: item.ahead })}
        </Button>
      </Tooltip>
    </WritersOnly>
  );
}

/** The red badge of a branch whose history the remote rewrote, and the choice it opens. */
export function RewrittenBadge({
  branch,
  lost,
  fetching,
  onFetch,
  className,
}: {
  branch: string;
  lost: number;
  fetching: boolean;
  onFetch: () => Promise<void>;
  className?: string;
}) {
  const { t } = useTranslation(["editor", "common"]);
  return (
    <PopoverRoot>
      <Tooltip content={t("branch.rewrittenText", { branch, count: lost })}>
        <Popover.Trigger
          render={
            <Button
              variant="outline"
              size="xs"
              className={
                className ?? "min-w-0 shrink gap-1 border-status-failed/50 text-status-failed"
              }
            />
          }
          disabled={fetching}
        >
          <History aria-hidden />
          <span className="truncate">
            {fetching ? t("branch.fetching") : t("branch.rewritten")}
          </span>
        </Popover.Trigger>
      </Tooltip>
      <PopoverPopup
        label={t("branch.rewrittenTitle")}
        className="flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 p-3 text-sm"
      >
        <p className="font-medium">{t("branch.rewrittenTitle")}</p>
        <p className="text-muted-foreground">
          {t("branch.rewrittenText", { branch, count: lost })}
        </p>
        <div className="flex justify-end gap-2">
          <Popover.Close render={<Button variant="outline" size="sm" />}>
            {t("common:actions.cancel")}
          </Popover.Close>
          <Popover.Close render={<Button size="sm" />} onClick={() => void onFetch()}>
            {t("branch.fetchKeep", { count: lost })}
          </Popover.Close>
        </div>
      </PopoverPopup>
    </PopoverRoot>
  );
}
