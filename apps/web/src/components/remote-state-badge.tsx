import { Link, useRouterState } from "@tanstack/react-router";
import { GitPullRequestArrow, Unplug } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Project } from "#src/api/generated/api.schemas";
import { badgeClassName } from "#src/components/project-status";
import { RewrittenBadge } from "#src/components/remote-ahead-badge";
import { useFetchRemote } from "#src/components/remote-fetch";
import { Tooltip } from "#src/components/ui/tooltip";
import { WritersOnly } from "#src/components/writers-only";
import { projectSettingsLink } from "#src/lib/links";

/**
 * What the remote says, in the header of the pages of a project: commits pushed from outside, a
 * history it rewrote, or no answer. The editor shows the first two beside its branch select, so it
 * keeps only the third here. Only a writer sees it: only a writer can fetch.
 */
export function RemoteStateBadge({ project }: { project: Project }) {
  const { t } = useTranslation(["projects", "editor"]);
  const inEditor = useRouterState({
    select: (state) => state.location.pathname.includes("/editor"),
  });
  const { state, fetching, fetchNow } = useFetchRemote(project.id);
  if (!state.data) return null;
  const down = state.data.state === "unreachable";
  const ahead = state.data.branches.reduce((sum, branch) => sum + branch.ahead, 0);
  const rewritten = state.data.branches.find((branch) => branch.lost > 0);
  let badge;
  if (down) {
    badge = (
      <Tooltip content={t("projects:status.remoteDownHint")}>
        <Link
          {...projectSettingsLink(project.slug, "repository")}
          className={badgeClassName("danger", true)}
        >
          <Unplug aria-hidden />
          <span>{t("projects:status.remoteDown")}</span>
        </Link>
      </Tooltip>
    );
  } else if (inEditor) {
    return null;
  } else if (rewritten) {
    badge = (
      <RewrittenBadge
        branch={rewritten.name}
        lost={rewritten.lost}
        fetching={fetching}
        onFetch={fetchNow}
        className={badgeClassName("danger", true)}
      />
    );
  } else if (ahead > 0) {
    badge = (
      <Tooltip content={t("projects:status.remoteAheadHint")}>
        <button
          type="button"
          disabled={fetching}
          className={badgeClassName("warning", true)}
          onClick={() => void fetchNow()}
        >
          <GitPullRequestArrow aria-hidden />
          <span>
            {fetching ? t("editor:branch.fetching") : t("editor:branch.onRemote", { count: ahead })}
          </span>
        </button>
      </Tooltip>
    );
  } else {
    return null;
  }
  return <WritersOnly>{badge}</WritersOnly>;
}
