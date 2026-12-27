import type { ComponentProps } from "react";

import type { Project } from "#src/api/generated/api.schemas";
import { RouteAccess } from "#src/components/organigram/route-access";
import { RouteField } from "#src/components/organigram/route-field";
import { StartField } from "#src/components/organigram/start-field";
import { WorkflowSettings } from "#src/components/organigram/workflow-settings";

type Settings = ComponentProps<typeof WorkflowSettings>;

/**
 * The settings tab of a workflow in the editor: its settings, and the three fields that write in
 * other files of the branch (the route, what starts it, who may call it). They wait for the drafts
 * of the branch, which they read before they change anything.
 */
export function WorkflowSettingsTab({
  project,
  branch,
  drafts,
  ...settings
}: Omit<Settings, "route" | "routeAccess" | "start"> & {
  project: Project;
  branch: string;
  /** The drafts of the branch, once they are read. */
  drafts: ComponentProps<typeof RouteField>["drafts"] | undefined;
}) {
  const { workflow, locked, onEdit } = settings;
  return (
    <WorkflowSettings
      {...settings}
      route={
        drafts &&
        workflow.trigger.type === "http" && (
          <RouteField
            projectId={project.id}
            branch={branch}
            drafts={drafts}
            workflow={workflow}
            trigger={workflow.trigger}
            locked={locked}
            onEdit={onEdit}
          />
        )
      }
      start={
        drafts && (
          <StartField
            projectId={project.id}
            branch={branch}
            drafts={drafts}
            workflow={workflow}
            locked={locked}
            onEdit={onEdit}
          />
        )
      }
      routeAccess={
        drafts && (
          <RouteAccess
            project={project}
            branch={branch}
            drafts={drafts}
            workflow={workflow}
            locked={locked}
            onEdit={onEdit}
          />
        )
      }
    />
  );
}
