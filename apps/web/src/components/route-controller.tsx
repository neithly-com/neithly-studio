import { type ControllerPlace, controllerPlaceIn } from "@repo/element-index";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { readShown } from "#src/components/new-element";
import { Combobox } from "#src/components/ui/combobox";
import { Field, FieldDescription, FieldError, FieldLabel } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { RequiredLabel } from "#src/components/ui/required-label";
import { fileName, folderOf } from "#src/lib/editor/files";

/** The choice of the field that makes a controller instead of picking one. */
export const NEW_CONTROLLER = "\u0000new";

/** The name of a controller as typed: `catalog`, `catalog.controller` or `catalog.controller.ts`. */
export const nameOfController = (typed: string) =>
  typed.trim().replace(/(\.controller)?(\.ts)?$/, "");

/**
 * The controllers a route may go in: those the module lists, and the controller file that is open
 * in the editor, first, where it is of the module's folder: the route goes where the person works.
 * One the module does not list yet is offered all the same (`unlisted`): the module then lists it.
 */
export function useRouteControllers({
  projectId,
  branch,
  open,
  openPath,
  modulePath,
  listed,
}: {
  projectId: string;
  branch: string;
  open: boolean;
  /** The file open in the editor. */
  openPath: string | undefined;
  modulePath: string | undefined;
  /** The controllers the module lists. */
  listed: readonly ControllerPlace[];
}) {
  const here =
    openPath !== undefined &&
    modulePath !== undefined &&
    openPath.endsWith(".controller.ts") &&
    folderOf(openPath) === folderOf(modulePath);
  const read = useQuery({
    queryKey: ["open-controller", projectId, branch, openPath],
    queryFn: () =>
      readShown(projectId, branch, openPath ?? "").then(
        (shown) => (shown && openPath ? controllerPlaceIn(openPath, shown.text) : undefined),
        () => undefined,
      ),
    enabled: open && here,
    staleTime: 10_000,
  });
  const opened = here ? read.data : undefined;
  const known = listed.find((place) => place.path === opened?.path);
  const unlisted = opened !== undefined && known === undefined ? opened : undefined;
  const first = known ?? unlisted;
  const controllers = first
    ? [first, ...listed.filter((place) => place.path !== first.path)]
    : [...listed];
  return { controllers, unlisted: unlisted?.path };
}

/**
 * The Controller field of « Nouvelle route »: the controllers to pick, or « Nouveau controller… »
 * with the name of its file, the path its routes start with, and its folder.
 */
export function ControllerField({
  controllers,
  unlisted,
  value,
  making,
  problem,
  choosing = false,
  name,
  prefix,
  folder,
  onPick,
}: {
  controllers: readonly ControllerPlace[];
  /** The path of the one the module does not list yet. */
  unlisted: string | undefined;
  /** The controller chosen, or none while a new one is made. */
  value: string;
  making: boolean;
  problem: ReactNode;
  /**
   * The problem is only that no application folder is chosen yet: said as help, not as an error,
   * until the field is touched (« Validated forms », `docs/dev/interface.md`).
   */
  choosing?: boolean;
  name: { value: string; onChange: (value: string) => void };
  prefix: { value: string; onChange: (value: string) => void };
  folder: { value: string; onChange: (value: string) => void };
  onPick: (value: string) => void;
}) {
  const { t } = useTranslation("editor");
  const controllerId = useId();
  const nameId = useId();
  const prefixId = useId();
  const folderId = useId();
  const [touched, setTouched] = useState(false);
  // Every way to change the field counts as touching it.
  const touching =
    <Value extends string>(change: (value: Value) => void) =>
    (value: Value) => {
      setTouched(true);
      change(value);
    };
  return (
    <Field>
      <RequiredLabel htmlFor={controllerId}>{t("flows.new.controller")}</RequiredLabel>
      <Combobox
        id={controllerId}
        mono
        options={[
          ...controllers.map((place) => ({
            value: place.path,
            label: fileName(place.path),
            fieldLabel: `${fileName(place.path)} · ${folderOf(place.path)}`,
            hint:
              place.path === unlisted
                ? `${folderOf(place.path)} · ${t("flows.new.controllerUnlisted")}`
                : folderOf(place.path),
          })),
          { value: NEW_CONTROLLER, label: t("flows.new.newController"), icon: <Plus /> },
        ]}
        value={making ? NEW_CONTROLLER : value}
        onValueChange={touching(onPick)}
      />
      {problem &&
        (choosing && !touched ? (
          <FieldDescription>{problem}</FieldDescription>
        ) : (
          <FieldError>{problem}</FieldError>
        ))}
      {making && (
        <div className="mt-3 grid grid-cols-[1fr_1fr_1.4fr] gap-3 rounded-lg border border-dashed p-3">
          <Field>
            <RequiredLabel htmlFor={nameId}>{t("flows.new.controllerName")}</RequiredLabel>
            <Input
              id={nameId}
              className="font-mono"
              value={name.value}
              placeholder="catalog.controller.ts"
              onChange={(event) => touching(name.onChange)(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={prefixId}>{t("flows.new.controllerPrefix")}</FieldLabel>
            <Input
              id={prefixId}
              className="font-mono"
              value={prefix.value}
              placeholder="/catalog"
              onChange={(event) => touching(prefix.onChange)(event.target.value)}
            />
          </Field>
          <Field>
            <RequiredLabel htmlFor={folderId}>{t("flows.new.controllerFolder")}</RequiredLabel>
            <Input
              id={folderId}
              className="font-mono"
              value={folder.value}
              onChange={(event) => touching(folder.onChange)(event.target.value)}
            />
          </Field>
        </div>
      )}
    </Field>
  );
}
