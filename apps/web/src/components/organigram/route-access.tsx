import {
  controllerOf,
  NEW_ROUTE_ACCESSES,
  routeAccessOf,
  type NewRouteAccess,
  withRouteAccess,
} from "@repo/element-index";
import type { IndexedWorkflow } from "@repo/element-index";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Drafts } from "#src/api/generated/api.schemas";
import { FormError } from "#src/components/form";
import {
  readShown,
  saveCreation,
  settledFile,
  useNearestModule,
  useServesKey,
} from "#src/components/new-element";
import { RouteKeyHelp } from "#src/components/organigram/route-key-help";
import type { MakeWorkflowEdit } from "#src/components/organigram/workflow-settings";
import { repositoryRefusal } from "#src/components/repository-settings";
import {
  addSignedInUsers,
  NoSignInNotice,
  useRouteAccesses,
} from "#src/components/signed-in-users";
import { Field, FieldDescription, FieldLabel } from "#src/components/ui/field";
import { Select } from "#src/components/ui/select";
import { folderOf } from "#src/lib/editor/files";

/** The controller that serves the route of a workflow: the one of its nearest module. */
export function useRouteController({
  projectId,
  branch,
  drafts,
  workflow,
}: {
  projectId: string;
  branch: string;
  drafts: Drafts;
  workflow: IndexedWorkflow;
}) {
  const nearest = useNearestModule({
    projectId,
    branch,
    folder: folderOf(workflow.path),
    drafts,
    open: true,
    nothing: "",
  });
  const place =
    nearest.modulePath && nearest.module.data
      ? controllerOf({
          path: nearest.modulePath,
          text: nearest.module.data.text,
        })
      : undefined;
  const controllerPath = place && !("refused" in place) && place.listed ? place.path : undefined;
  const key = ["route-access", projectId, branch, controllerPath];
  const controller = useQuery({
    queryKey: key,
    queryFn: () => readShown(projectId, branch, controllerPath!),
    enabled: controllerPath !== undefined,
  });
  return { controllerPath, controller, key };
}

/**
 * Who may call the route of an HTTP workflow (ADR 0041, ADR 0069), as its controller says it:
 * `@ForKey()` or `@ForUser()` on the method that runs it, which then gives the workflow its caller.
 * Changed in the controller, saved as a draft like the files a creation
 * writes; nothing is offered where the project has no key, or where no controller runs the
 * workflow (the Code view then says what is there).
 */
export function RouteAccess({
  project,
  branch,
  drafts,
  workflow,
  locked,
  onEdit,
}: {
  project: { id: string; slug: string };
  branch: string;
  drafts: Drafts;
  workflow: IndexedWorkflow;
  locked: boolean;
  /** Changes the file of the workflow as typing: its class says it takes the caller. */
  onEdit: MakeWorkflowEdit;
}) {
  const projectId = project.id;
  const folder = folderOf(workflow.path);
  const { t } = useTranslation("creating");
  const queryClient = useQueryClient();
  const id = useId();
  const keyed = useServesKey({ projectId, branch, folder, enabled: true });
  const accesses = useRouteAccesses({
    projectId,
    branch,
    folder,
    enabled: keyed,
  });
  const { controllerPath, controller, key } = useRouteController({
    projectId,
    branch,
    drafts,
    workflow,
  });
  const [failure, setFailure] = useState<string>();
  const [sending, setSending] = useState(false);

  const className = workflow.declaredAs;
  const access =
    controllerPath && controller.data && className
      ? routeAccessOf({ path: controllerPath, text: controller.data.text }, className)
      : undefined;
  if (!keyed || access === undefined || controllerPath === undefined || className === undefined) {
    return null;
  }

  const change = async (wanted: NewRouteAccess) => {
    setFailure(undefined);
    setSending(true);
    try {
      const failed =
        wanted === "user"
          ? await addSignedInUsers({ projectId, branch, folder }, queryClient)
          : undefined;
      if (failed !== undefined) {
        setFailure(failed);
        return;
      }
      // As it is now, once what its pane saves is saved: a save landing after would be written over.
      const settled = await settledFile(projectId, branch, controllerPath);
      if ("failure" in settled) {
        setFailure(settled.failure);
        return;
      }
      if (!settled.shown) {
        setFailure(t("gone", { path: controllerPath }));
        return;
      }
      const changed = withRouteAccess(
        { path: controllerPath, text: settled.shown.text },
        className,
        wanted,
      );
      if ("refused" in changed) {
        setFailure(changed.refused);
        return;
      }
      // The workflow first: it refuses to lose a caller its code reads.
      if (wanted === "user" || access === "user") {
        const refused = await onEdit({
          kind: "workflow-caller",
          takes: wanted === "user",
        });
        if (refused !== undefined) {
          setFailure(refused);
          return;
        }
      }
      await saveCreation({
        projectId,
        branch,
        drafts,
        files: [{ path: controllerPath, text: changed.text, added: false }],
        read: new Map([[controllerPath, settled.shown]]),
        queryClient,
      });
      await queryClient.invalidateQueries({ queryKey: key });
    } catch (error) {
      setFailure(t("failed", { reason: repositoryRefusal(error) }));
    } finally {
      setSending(false);
    }
  };

  return (
    <Field>
      <div className="flex items-center gap-1">
        <FieldLabel htmlFor={id}>{t("workflow.access")}</FieldLabel>
        {access === "key" && <RouteKeyHelp />}
      </div>
      <Select
        id={id}
        value={access}
        disabled={locked || sending}
        aria-describedby={access === "user" ? undefined : `${id}-hint`}
        onChange={(changed) => void change(changed.target.value as NewRouteAccess)}
      >
        {NEW_ROUTE_ACCESSES.filter((one) => one === access || accesses.includes(one)).map((one) => (
          <option key={one} value={one}>
            {t(`workflow.accesses.${one}`)}
          </option>
        ))}
      </Select>
      {access === "user" ? (
        <NoSignInNotice project={project} branch={branch} folder={folder} />
      ) : (
        <FieldDescription id={`${id}-hint`}>{t(`workflow.accessHints.${access}`)}</FieldDescription>
      )}
      {failure && <FormError message={failure} />}
    </Field>
  );
}
