import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import {
  getListEnvironmentWorkflowsQueryKey,
  getReadApplicationRoutesQueryKey,
  getReadDevQueryKey,
  getReadEnvironmentPlanQueryKey,
  useReadDev,
} from "#src/api/generated/api";
import type { Project } from "#src/api/generated/api.schemas";
import { running } from "#src/components/checks-status";
import { i18n } from "#src/i18n/i18n";
import { listOf } from "#src/lib/format";
import type { EnvironmentPlace } from "#src/lib/links";
import { POLL_MS } from "#src/lib/polling";

/**
 * The descriptions of the APIs of Dev, their routes and its workflows, read again as soon as Dev runs another
 * commit, and again when its deploy ends. They are kept a minute, so a workflow committed and
 * deployed stayed missing from the page until it was reloaded (test of 2026-12-13). Dev writes the
 * commit it runs as it starts its applications, before they answer: read then alone, they were
 * still the old ones, or none (J18). Dev is read as « Code déployé » reads it: every 2 s while it
 * deploys, at the pace of the environment otherwise. Another environment is deployed outside the
 * tool, which cannot tell when: its descriptions keep their minute.
 *
 * Gives the names of the applications Dev starts while it deploys: they may not answer yet.
 */
export function usePlanFollowsDev(
  place: EnvironmentPlace,
  environment: { deployedByTool: boolean },
) {
  const queryClient = useQueryClient();
  const { projectId, environmentId } = place;
  const dev = useReadDev(projectId, environmentId, {
    query: {
      enabled: environment.deployedByTool,
      retry: false,
      refetchInterval: (query) => (running(query.state.data?.job) ? 2000 : POLL_MS.environment),
    },
  });
  const state = environment.deployedByTool ? dev.data : undefined;
  // The commit Dev runs, and when its last deploy ended: either changing reads the page again.
  const deploy = state && `${state.commit ?? ""} ${state.job?.endedAt ?? ""}`;
  // The deploy the page was read with: the first one read changes nothing.
  const seen = useRef(deploy);
  // The applications of Dev, kept out of the dependencies of the effect: a new list at each read.
  const applications = useRef<readonly string[]>([]);
  useEffect(() => {
    applications.current = state?.applications.map((item) => item.applicationId) ?? [];
  });
  useEffect(() => {
    if (deploy === undefined) {
      return;
    }
    if (seen.current !== undefined && seen.current !== deploy) {
      void queryClient.invalidateQueries({
        queryKey: getReadEnvironmentPlanQueryKey(projectId, environmentId),
      });
      void queryClient.invalidateQueries({
        queryKey: getListEnvironmentWorkflowsQueryKey(projectId, environmentId),
      });
      for (const applicationId of applications.current) {
        void queryClient.invalidateQueries({
          queryKey: getReadApplicationRoutesQueryKey(projectId, environmentId, applicationId),
        });
      }
    }
    seen.current = deploy;
  }, [deploy, queryClient, projectId, environmentId]);
  return state && running(state.job)
    ? { starting: state.applications.map((application) => application.name) }
    : { starting: undefined };
}

/**
 * The Dev of a project read again now, after a commit or a merge that deploys it: its badge said
 * nothing until its next read, up to 15 s later.
 */
export function readDevAgain(
  queryClient: QueryClient,
  project: Pick<Project, "id" | "environments">,
) {
  const read = () => {
    for (const environment of project.environments) {
      if (environment.deployedByTool) {
        void queryClient.invalidateQueries({
          queryKey: getReadDevQueryKey(project.id, environment.id),
        });
      }
    }
  };
  read();
  // Once more: the API starts the deploy in the background, after it has answered.
  setTimeout(read, 2000);
}

/**
 * What a page of Dev says while its applications start, rather than that it has nothing or that
 * nothing answers.
 */
export function startingWords(starting: string[]) {
  if (starting.length === 0) {
    return i18n.t("editor:starting.deploying");
  }
  return i18n.t("editor:starting.applications", {
    count: starting.length,
    names: listOf(starting),
  });
}
