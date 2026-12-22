import { sameProjectName } from "@repo/schemas";
import { useState } from "react";

import { useListProjects } from "#src/api/generated/api";
import { errorMessage } from "#src/components/form";
import { i18n } from "#src/i18n/i18n";

/**
 * Why the name typed for a project cannot be taken: another project of the list has it, or the
 * API said so of one the viewer does not see (ADR 0066). `refused` keeps that answer, and says
 * whether the failure was one. A project keeps the name it has (`own`).
 */
export function useTakenName(name: string, own?: { id: string; name: string }) {
  const projects = useListProjects();
  const [answer, setAnswer] = useState<{ name: string; message: string }>();
  const other =
    own && sameProjectName(own.name, name)
      ? undefined
      : projects.data?.projects.find(
          (project) => project.id !== own?.id && sameProjectName(project.name, name),
        );
  const message = other
    ? i18n.t("errors:refusal.project_name_taken", { name: other.name, slug: other.slug })
    : answer && sameProjectName(answer.name, name)
      ? answer.message
      : undefined;
  const refused = (error: unknown) => {
    const failed = error as Error & { status?: number; info?: { problem?: string } };
    // Without its name when the viewer does not reach it.
    const taken =
      failed.info?.problem === "project_name_taken" ||
      failed.info?.problem === "project_name_unavailable";
    if (taken) {
      setAnswer({ name, message: errorMessage(failed) });
    }
    return taken;
  };
  return { message, refused };
}
