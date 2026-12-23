import { useQueryClient } from "@tanstack/react-query";
import { GitPullRequestArrow } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  fetchRepository,
  getGetRepositoryQueryKey,
  getListJobsQueryKey,
  getReadRepositoryConnectionQueryKey,
  useReadRepositoryRemoteState,
} from "#src/api/generated/api";
import { repositoryRefusal } from "#src/components/repository-settings";
import { Button } from "#src/components/ui/button";
import { Tooltip } from "#src/components/ui/tooltip";
import { WritersOnly } from "#src/components/writers-only";
import { hideToast, showToast } from "#src/lib/toasts";

/** How long what the remote has ahead is trusted: the server keeps it as long, and asks no more. */
const REMOTE_STATE_MS = 60_000;

/**
 * The commits pushed to the remote from outside the tool that the branch has not, beside its
 * select: « 2 on remote ». Pressed, it fetches them (Dev deploys again as it does after any
 * fetch). Nothing is shown with no remote, one that does not answer, or while it is read: a hint
 * that never fails the editor, and that only a writer can act on.
 */
export function RemoteAheadBadge({ projectId, branch }: { projectId: string; branch: string }) {
  const { t } = useTranslation(["editor", "common"]);
  const queryClient = useQueryClient();
  const [fetching, setFetching] = useState(false);
  const state = useReadRepositoryRemoteState(projectId, {
    query: { staleTime: REMOTE_STATE_MS, refetchInterval: REMOTE_STATE_MS, retry: false },
  });
  const ahead = state.data?.branches.find((item) => item.name === branch)?.ahead;
  if (ahead === undefined || ahead === 0) return null;
  return (
    <WritersOnly>
      <Tooltip content={t("branch.onRemoteTip", { branch })}>
        <Button
          variant="outline"
          size="xs"
          disabled={fetching}
          className="shrink-0 gap-1 border-status-waiting/40 text-status-waiting"
          onClick={async () => {
            setFetching(true);
            hideToast("remote-fetch");
            try {
              queryClient.setQueryData(
                getGetRepositoryQueryKey(projectId),
                await fetchRepository(projectId),
              );
              void queryClient.invalidateQueries({
                queryKey: getReadRepositoryConnectionQueryKey(projectId),
              });
              void queryClient.invalidateQueries({ queryKey: getListJobsQueryKey(projectId) });
              await state.refetch();
            } catch (error) {
              showToast("remote-fetch", {
                text: repositoryRefusal(error),
                closeLabel: t("common:actions.close"),
                onClose: () => hideToast("remote-fetch"),
              });
            } finally {
              setFetching(false);
            }
          }}
        >
          <GitPullRequestArrow aria-hidden />
          {fetching ? t("branch.fetching") : t("branch.onRemote", { count: ahead })}
        </Button>
      </Tooltip>
    </WritersOnly>
  );
}
