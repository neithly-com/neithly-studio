import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  fetchRepository,
  getGetRepositoryQueryKey,
  getListJobsQueryKey,
  getReadRepositoryConnectionQueryKey,
  recoverKeptHistory,
  useReadRepositoryRemoteState,
} from "#src/api/generated/api";
import { repositoryRefusal } from "#src/components/repository-refusal";
import { hideToast, showToast } from "#src/lib/toasts";

/** How long what the remote has ahead is trusted: the server keeps it as long, and asks no more. */
const REMOTE_STATE_MS = 60_000;

/** What the remote has ahead, and the histories a fetch kept: read once a minute at most. */
export function useRemoteState(projectId: string) {
  return useReadRepositoryRemoteState(projectId, {
    query: { staleTime: REMOTE_STATE_MS, refetchInterval: REMOTE_STATE_MS, retry: false },
  });
}

/**
 * Fetches the remote (Dev deploys again as it does after any fetch). A history the fetch replaced
 * is not lost: it is kept, and said at once, with the way to bring it back as a branch.
 */
export function useFetchRemote(projectId: string) {
  const { t } = useTranslation(["editor", "common"]);
  const queryClient = useQueryClient();
  const state = useRemoteState(projectId);
  const [fetching, setFetching] = useState(false);

  const recover = async (head: string) => {
    hideToast("remote-kept");
    try {
      const made = await recoverKeptHistory(projectId, { head });
      // (the key of the summary is a prefix of none of them: a predicate, as the changes dialog does)
      void queryClient.invalidateQueries({
        predicate: (query) => {
          console.log("KEY", JSON.stringify(query.queryKey), query.getObserversCount());
          return (
            typeof query.queryKey[0] === "string" &&
            query.queryKey[0].includes(`/projects/${projectId}/repository`)
          );
        },
      });
      await state.refetch();
      showToast("remote-kept", {
        text: t("branch.recovered", { name: made.name }),
        emphasis: made.name,
        closeLabel: t("common:actions.close"),
        onClose: () => hideToast("remote-kept"),
      });
    } catch (error) {
      showToast("remote-kept", {
        text: repositoryRefusal(error),
        tone: "error",
        closeLabel: t("common:actions.close"),
        onClose: () => hideToast("remote-kept"),
      });
    }
  };

  const fetchNow = async () => {
    setFetching(true);
    hideToast("remote-fetch");
    const known = new Set(state.data?.kept.map((history) => history.head));
    try {
      queryClient.setQueryData(
        getGetRepositoryQueryKey(projectId),
        await fetchRepository(projectId),
      );
      // The files and branches under it changed too: the tree must not show what the fetch took.
      // The key of the summary is a prefix of none of them: a predicate, as the changes dialog has.
      void queryClient.invalidateQueries({
        predicate: (query) =>
          typeof query.queryKey[0] === "string" &&
          query.queryKey[0].includes(`/projects/${projectId}/repository`),
      });
      void queryClient.invalidateQueries({
        queryKey: getReadRepositoryConnectionQueryKey(projectId),
      });
      void queryClient.invalidateQueries({ queryKey: getListJobsQueryKey(projectId) });
      const after = (await state.refetch()).data;
      const fresh = after?.kept.filter((history) => !known.has(history.head)) ?? [];
      if (fresh[0]) {
        const head = fresh[0].head;
        showToast("remote-kept", {
          text: t("branch.kept", {
            count: fresh.reduce((sum, history) => sum + history.commits, 0),
          }),
          closeLabel: t("common:actions.close"),
          onClose: () => hideToast("remote-kept"),
          action: { label: t("branch.recover"), onClick: () => void recover(head) },
        });
      }
    } catch (error) {
      showToast("remote-fetch", {
        text: repositoryRefusal(error),
        closeLabel: t("common:actions.close"),
        onClose: () => hideToast("remote-fetch"),
      });
    } finally {
      setFetching(false);
    }
  };

  return { state, fetching, fetchNow };
}
