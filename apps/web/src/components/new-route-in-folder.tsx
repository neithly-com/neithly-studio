import {
  applyChanges,
  controllerPlaceOf,
  controllersOf,
  createController,
  listController,
  decoratorPathOf,
  editWorkflow,
  guardPathOf,
  type IndexedTable,
  type IndexedWorkflow,
  type NewRouteStatus,
  routeToWorkflow,
  servesKey,
  servesOperations,
} from "@repo/element-index";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Drafts } from "#src/api/generated/api.schemas";
import { useIndexWithDrafts } from "#src/components/index-with-drafts";
import {
  readShown,
  saveCreation,
  settledFile,
  useNearestModule,
} from "#src/components/new-element";
import { NewWorkflowDialog } from "#src/components/new-workflow-dialog";
import { repositoryRefusal } from "#src/components/repository-refusal";
import {
  ControllerField,
  NEW_CONTROLLER,
  nameOfController,
  useRouteControllers,
} from "#src/components/route-controller";
import {
  NewRouteDialog,
  type RouteEdit,
  RouteKinds,
  type WorkflowLink,
  WorkflowChoice,
} from "#src/components/route-dialogs";
import { folderOf } from "#src/lib/editor/files";

/**
 * « Nouvelle route » from a folder (the « + » menu, the right click of a folder): the window of a
 * route, with the controller it goes in asked first. The controllers are those of the module that
 * lists the folder, as a new workflow finds its own; the route is written in the one chosen, as a
 * draft, as the editor writes it in a controller that is open.
 */
function RouteInFolder({
  project,
  branch,
  folder,
  openPath,
  drafts,
  open,
  onOpenChange,
  onCreated,
}: {
  project: { id: string; slug: string };
  branch: string;
  folder: string;
  /** The file open in the editor: its controller is the one proposed. */
  openPath?: string | undefined;
  drafts: Drafts;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Written: the path of the controller. */
  onCreated: (path: string) => void;
}) {
  const { t } = useTranslation("editor");
  const queryClient = useQueryClient();
  const index = useIndexWithDrafts(project.id, branch, { enabled: open });
  const elements = index.data?.elements ?? [];
  // The folder of a controller to make: that of the click, which it may change.
  const [typedFolder, setTypedFolder] = useState<string>();
  const where = typedFolder ?? folder;
  const nearest = useNearestModule({
    projectId: project.id,
    branch,
    folder: where,
    drafts,
    open,
    nothing: t("flows.new.noModule"),
  });
  const module = nearest.module.data;
  // A controller goes beside the module that lists it, not in the folder of a workflow below it.
  const controllerFolder =
    typedFolder ?? (nearest.modulePath ? folderOf(nearest.modulePath) : folder);
  const found =
    module && nearest.modulePath
      ? controllersOf({ path: nearest.modulePath, text: module.text })
      : undefined;
  // One to create (the module lists none) is a later step: nothing is offered to write in yet.
  const { controllers, unlisted } = useRouteControllers({
    projectId: project.id,
    branch,
    open,
    openPath,
    modulePath: nearest.modulePath,
    listed: Array.isArray(found) ? found.filter((place) => place.listed) : [],
  });
  // Why there is nothing to choose, said under the field, not only once Create is pressed.
  const problem =
    nearest.placeProblem ?? (found && !Array.isArray(found) ? found.refused : undefined);
  const [newWorkflow, setNewWorkflow] = useState(false);
  const [back, setBack] = useState(false);
  const [backKey, setBackKey] = useState(0);
  const [picked, setPicked] = useState<string>();
  const [newName, setNewName] = useState("");
  const [prefix, setPrefix] = useState("");
  // A folder whose module lists no controller has nothing to pick: one is made.
  const making = picked === NEW_CONTROLLER || (picked === undefined && controllers.length === 0);
  const chosen = making
    ? undefined
    : (controllers.find((place) => place.path === picked) ?? controllers[0]);

  const onEdit: RouteEdit = async (edit) => {
    if (making) return makeController(edit);
    if (!chosen) return t("flows.new.noController");
    try {
      const [settled, settledModule] = await Promise.all([
        settledFile(project.id, branch, chosen.path),
        // The module is read only to list a controller it does not list yet.
        nearest.modulePath && chosen.path === unlisted
          ? settledFile(project.id, branch, nearest.modulePath)
          : undefined,
      ]);
      if ("failure" in settled) return settled.failure;
      if (settledModule && "failure" in settledModule) return settledModule.failure;
      if (!settled.shown) return t("flows.new.noController");
      const done = editWorkflow(chosen.path, settled.shown.text, edit, elements);
      if ("refused" in done) return done.refused;
      // A controller the module does not list yet is listed with its first route: unlisted, Nest
      // would not serve it.
      const listing =
        chosen.path === unlisted && nearest.modulePath && settledModule?.shown
          ? listController({ path: nearest.modulePath, text: settledModule.shown.text }, chosen)
          : undefined;
      if (listing && "refused" in listing) return listing.refused;
      await saveCreation({
        projectId: project.id,
        branch,
        drafts,
        files: [
          ...(listing && nearest.modulePath
            ? [{ path: nearest.modulePath, text: listing.moduleText, added: false }]
            : []),
          {
            path: chosen.path,
            text: applyChanges(settled.shown.text, done.changes),
            added: false,
          },
        ],
        read: new Map([
          [chosen.path, settled.shown],
          ...(listing && nearest.modulePath && settledModule?.shown
            ? [[nearest.modulePath, settledModule.shown] as const]
            : []),
        ]),
        queryClient,
      });
      onCreated(chosen.path);
      return undefined;
    } catch (error) {
      return repositoryRefusal(error);
    }
  };

  /** A controller made, listed in its module, with the route in it: two files, as one draft each. */
  const makeController: RouteEdit = async (edit) => {
    const place = controllerPlaceOf(controllerFolder, nameOfController(newName));
    if (!place) return t("flows.new.controllerNameMissing");
    if (!module || !nearest.modulePath) return problem ?? t("flows.new.noController");
    try {
      const [settledModule, settledOwn] = await Promise.all([
        settledFile(project.id, branch, nearest.modulePath),
        settledFile(project.id, branch, place.path),
      ]);
      if ("failure" in settledModule) return settledModule.failure;
      if ("failure" in settledOwn) return settledOwn.failure;
      if (!settledModule.shown) return t("flows.new.noController");
      if (settledOwn.shown) return t("flows.new.controllerExists", { path: place.path });
      const made = createController(
        { path: nearest.modulePath, text: settledModule.shown.text },
        place,
        prefix,
      );
      if ("refused" in made) return made.refused;
      const done = editWorkflow(place.path, made.controller.text, edit, elements);
      if ("refused" in done) return done.refused;
      await saveCreation({
        projectId: project.id,
        branch,
        drafts,
        files: [
          { path: nearest.modulePath, text: made.moduleText, added: false },
          { ...made.controller, text: applyChanges(made.controller.text, done.changes) },
        ],
        read: new Map([[nearest.modulePath, settledModule.shown]]),
        queryClient,
      });
      onCreated(place.path);
      return undefined;
    } catch (error) {
      return repositoryRefusal(error);
    }
  };

  /** A route that runs a workflow that exists, in the controller chosen or made. */
  const linkWorkflow = async (link: WorkflowLink) => {
    const place = making ? controllerPlaceOf(controllerFolder, nameOfController(newName)) : chosen;
    if (!place) return making ? t("flows.new.controllerNameMissing") : t("flows.new.noController");
    if (!module || !nearest.modulePath) return problem ?? t("flows.new.noController");
    const modulePath = nearest.modulePath;
    try {
      const [settledModule, settledOwn, documented, keyed] = await Promise.all([
        settledFile(project.id, branch, modulePath),
        settledFile(project.id, branch, place.path),
        readShown(project.id, branch, decoratorPathOf(where)).then(
          (shown) => shown !== null && servesOperations(shown.text),
          () => false,
        ),
        readShown(project.id, branch, guardPathOf(where)).then(
          (shown) => shown !== null && servesKey(shown.text),
        ),
      ]);
      if ("failure" in settledModule) return settledModule.failure;
      if ("failure" in settledOwn) return settledOwn.failure;
      if (!settledModule.shown) return t("flows.new.noController");
      let moduleText = settledModule.shown.text;
      let controllerText = settledOwn.shown?.text;
      if (making) {
        if (controllerText !== undefined)
          return t("flows.new.controllerExists", { path: place.path });
        const made = createController({ path: modulePath, text: moduleText }, place, prefix);
        if ("refused" in made) return made.refused;
        moduleText = made.moduleText;
        controllerText = made.controller.text;
      } else if (controllerText === undefined) {
        return t("flows.new.noController");
      } else if (place.path === unlisted) {
        const listing = listController({ path: modulePath, text: moduleText }, place);
        if ("refused" in listing) return listing.refused;
        moduleText = listing.moduleText;
      }
      const done = routeToWorkflow(
        {
          path: link.path,
          method: link.method,
          route: `/${link.route}`,
          access: link.access,
          ...(link.status === undefined ? {} : { status: link.status as NewRouteStatus }),
          ...(link.summary === undefined ? {} : { summary: link.summary }),
        },
        { path: modulePath, text: moduleText },
        { ...place, listed: true, text: controllerText },
        { documented, keyed },
      );
      if ("refused" in done) return done.refused;
      const read = new Map([[modulePath, settledModule.shown]]);
      if (settledOwn.shown) read.set(place.path, settledOwn.shown);
      await saveCreation({
        projectId: project.id,
        branch,
        drafts,
        files: [
          ...(moduleText === settledModule.shown.text
            ? []
            : [{ path: modulePath, text: moduleText, added: false }]),
          done.controller,
        ],
        read,
        queryClient,
      });
      onCreated(place.path);
      return undefined;
    } catch (error) {
      return repositoryRefusal(error);
    }
  };

  const controllerField = (
    <ControllerField
      controllers={controllers}
      unlisted={unlisted}
      value={chosen?.path ?? ""}
      making={making}
      problem={problem}
      choosing={nearest.root === undefined}
      name={{ value: newName, onChange: setNewName }}
      prefix={{ value: prefix, onChange: setPrefix }}
      folder={{ value: controllerFolder, onChange: setTypedFolder }}
      onPick={setPicked}
    />
  );
  const backToRoute = (workflow: boolean) => {
    setNewWorkflow(false);
    setBack(workflow);
    setBackKey((key) => key + 1);
  };

  return (
    <>
      <NewRouteDialog
        key={backKey}
        workflows={elements.filter(
          (element): element is IndexedWorkflow => element.kind === "workflow",
        )}
        onLinkWorkflow={linkWorkflow}
        open={open && !newWorkflow}
        onOpenChange={onOpenChange}
        tables={elements.filter((element): element is IndexedTable => element.kind === "table")}
        onEdit={onEdit}
        users={{ project, branch, folder, drafts }}
        controller={controllerField}
        onNewWorkflowHere={() => setNewWorkflow(true)}
        initialWorkflow={back}
      />
      {open && newWorkflow && (
        <NewWorkflowDialog
          projectId={project.id}
          branch={branch}
          folder={where}
          drafts={drafts}
          open
          onOpenChange={(next) => {
            if (!next) setNewWorkflow(false);
            onOpenChange(next);
          }}
          onCreated={onCreated}
          route={{
            lead: (
              <>
                <RouteKinds workflow onChange={(workflow) => !workflow && backToRoute(false)} />
                {controllerField}
                <WorkflowChoice
                  value="new"
                  onChange={(next) => next === "existing" && backToRoute(true)}
                />
              </>
            ),
            controller: (moduleFile) => {
              if (making) {
                return (
                  controllerPlaceOf(controllerFolder, nameOfController(newName), prefix) ?? {
                    refused: t("flows.new.controllerNameMissing"),
                  }
                );
              }
              const listed = controllersOf(moduleFile);
              if (!Array.isArray(listed)) return listed;
              return (
                listed.find((place) => place.path === chosen?.path) ?? {
                  refused: t("flows.new.noController"),
                }
              );
            },
          }}
        />
      )}
    </>
  );
}

/**
 * « Nouvelle route » from a folder. What was typed or chosen is forgotten each time the window
 * closes: the body is made again at the next opening.
 */
export function NewRouteInFolderDialog(props: Parameters<typeof RouteInFolder>[0]) {
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (wasOpen !== props.open) {
    setWasOpen(props.open);
    if (!props.open) setSession((count) => count + 1);
  }
  return <RouteInFolder key={session} {...props} />;
}
