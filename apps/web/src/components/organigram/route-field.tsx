import {
  editRoute,
  type IndexedWorkflow,
  NEW_ROUTE_METHODS,
  type WorkflowRoute,
} from "@repo/element-index";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Drafts } from "#src/api/generated/api.schemas";
import { saveCreation, settledFile, type Shown } from "#src/components/new-element";
import { ChoiceSelect, SettingField } from "#src/components/organigram/part-settings";
import { useRouteController } from "#src/components/organigram/route-access";
import { type MakeWorkflowEdit, RouteOf } from "#src/components/organigram/workflow-settings";
import { repositoryRefusal } from "#src/components/repository-settings";
import { methodTone } from "#src/components/routes";
import { cn } from "#src/lib/utils";

/**
 * The route of an HTTP workflow, changed in place: in the workflow, as an edit of its pane, and in
 * the controller of its module, saved as a draft. Read only where no controller of the project
 * serves it (the Code view then says what is there).
 */
export function RouteField({
  projectId,
  branch,
  drafts,
  workflow,
  trigger,
  locked,
  onEdit,
}: {
  projectId: string;
  branch: string;
  drafts: Drafts;
  workflow: IndexedWorkflow;
  trigger: { method?: string; path?: string };
  locked: boolean;
  onEdit: MakeWorkflowEdit;
}) {
  const { t } = useTranslation("parts");
  const { t: creating } = useTranslation("creating");
  const queryClient = useQueryClient();
  const id = useId();
  const { controllerPath, controller, key } = useRouteController({
    projectId,
    branch,
    drafts,
    workflow,
  });
  const [sending, setSending] = useState(false);
  const { method, path } = trigger;
  const className = workflow.declaredAs;
  if (!controllerPath || !controller.data || !className || !method || path === undefined) {
    return <RouteOf trigger={trigger} />;
  }

  const save = async (files: Parameters<typeof saveCreation>[0]["files"], read: Shown) => {
    await saveCreation({
      projectId,
      branch,
      drafts,
      files,
      read: new Map([[controllerPath, read]]),
      queryClient,
    });
    await queryClient.invalidateQueries({ queryKey: key });
  };

  // Why it is not written, said under the field that was changed.
  const change = async (route: WorkflowRoute) => {
    setSending(true);
    try {
      // As they are now, once what their panes save is saved.
      const own = await settledFile(projectId, branch, workflow.path);
      if ("failure" in own) return own.failure;
      const served = await settledFile(projectId, branch, controllerPath);
      if ("failure" in served) return served.failure;
      if (!own.shown) return creating("gone", { path: workflow.path });
      if (!served.shown) return creating("gone", { path: controllerPath });
      const changed = editRoute(
        { path: workflow.path, text: own.shown.text },
        { path: controllerPath, text: served.shown.text },
        className,
        route,
      );
      if ("refused" in changed) return changed.refused;
      const files = changed.files.filter((file) => file.path === controllerPath);
      if (files.length === 0) return undefined;
      // The controller first: should it not be saved, nothing has changed.
      await save(files, served.shown);
      const refused = await onEdit({ kind: "workflow-route", route });
      if (refused !== undefined) {
        // The workflow keeps its route: the controller is given its own back.
        const written = await settledFile(projectId, branch, controllerPath);
        if (!("failure" in written) && written.shown) {
          await save(
            [{ path: controllerPath, text: served.shown.text, added: false }],
            written.shown,
          );
        }
      }
      return refused;
    } catch (error) {
      return creating("failed", { reason: repositoryRefusal(error) });
    } finally {
      setSending(false);
    }
  };
  const disabled = locked || sending;

  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1">
      <span id={id} className="text-xs font-medium text-muted-foreground">
        {t("workflow.route")}
      </span>
      <div className="flex items-start gap-2">
        <ChoiceSelect
          label={t("workflow.routeMethod")}
          hideLabel
          value={method}
          options={NEW_ROUTE_METHODS}
          disabled={disabled}
          className="w-28"
          tone={(one) => cn("font-mono font-semibold", methodTone(one))}
          onChoose={(next) => change({ method: next as WorkflowRoute["method"], path })}
        />
        <div className="min-w-0 flex-1">
          <SettingField
            label={t("workflow.routePath")}
            hideLabel
            mono
            value={path}
            disabled={disabled}
            onCommit={(next) => change({ method: method as WorkflowRoute["method"], path: next })}
          />
        </div>
      </div>
    </div>
  );
}
