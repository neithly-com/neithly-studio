import { normalRoute } from "@repo/element-index";
import type { TFunction } from "i18next";
import {
  ArrowLeftRight,
  FileText,
  KeyRound,
  Package,
  Plug,
  Table2,
  Workflow,
  Zap,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import type { BringsItem, BringsKind } from "#src/components/extensions/extension-brings";
import { cronSaid } from "#src/lib/schedule-said";

/**
 * What each hook point lets an extension do, and what to know of it before accepting it (ADR 0076).
 * One that is not here, of a newer API, is said by its name.
 */
const HOOK_POINT_TEXTS = {
  "nestjs.imports@1": {
    label: "add.hookPoints.nestjsModule",
    note: "add.hookPoints.nestjsModuleNote",
  },
  "api.request@1": { label: "add.hookPoints.apiRequest", note: undefined },
  "api.person-status@1": { label: "add.hookPoints.personStatus", note: undefined },
  "api.person-action@1": {
    label: "add.hookPoints.personAction",
    note: "add.hookPoints.personActionNote",
  },
} as const;

/** Its texts, by its name: the points of a newer API have none. */
const textsOf = (at: string) =>
  Object.entries(HOOK_POINT_TEXTS).find(([point]) => point === at)?.[1];

/** As the changes of the editor colour them: added green, changed amber, removed red. */
const FILE_TONE = {
  added: "text-status-completed",
  changed: "text-status-waiting",
  removed: "text-destructive",
} as const;

type Brought = { label: string; extension: string | null };

/**
 * What the person turns off, to put switches on the lines (ADR 0097): the ids they chose, and what
 * to do when one changes. Without it the lines have no switch.
 */
export type ElementChoice = {
  off: ReadonlySet<string>;
  onToggle: (id: string, on: boolean) => void;
  /** Why a table cannot be turned off, where the tables already exist and have data to keep. */
  tablesLocked?: string;
};

/** What the person has turned off: not what is off only because the elements it served are. */
export const chosenOff = (
  elements: ExtensionPreview["elements"] | undefined,
): ReadonlySet<string> =>
  new Set(elements?.filter((each) => each.off && each.followedBy.length === 0).map(({ id }) => id));

function bringsOf(
  preview: ExtensionPreview,
  t: TFunction<"extensions">,
  saidTime: (schedule: { cron: string; timezone: string }) => string,
  choice?: ElementChoice,
  list: (names: string[]) => string = (names) => names.join(", "),
): BringsKind[] {
  // Absent from an API older than this console.
  const elements = new Map((preview.elements ?? []).map((element) => [element.id, element]));
  /** The switch of a line, when the extension has the element and the person may choose. */
  const toggleOf = (id: string): Pick<BringsItem, "toggle"> => {
    const element = elements.get(id);
    if (choice === undefined || element === undefined) return {};
    const followed = element.off && element.followedBy.length > 0;
    const served = element.followedBy.map((each) => elements.get(each)?.name ?? each);
    const routes = element.followedBy.every((each) => each.startsWith("route:"));
    return {
      toggle: {
        on: !choice.off.has(id) && !followed,
        onChange: (on) => choice.onToggle(id, on),
        ...(element.lock !== null
          ? { locked: t(`add.lock.${element.lock}`) }
          : id.startsWith("table:") && choice.tablesLocked !== undefined
            ? { locked: choice.tablesLocked }
            : {}),
        ...(followed
          ? {
              because: t(routes ? "add.followedByRoutes" : "add.followedBy", {
                names: list(served),
                count: served.length,
              }),
            }
          : {}),
      },
    };
  };
  // One of an extension that comes along says which.
  const named = ({ label, extension }: Brought) =>
    extension === null ? label : t("add.ofExtension", { label, name: extension });
  return [
    {
      id: "workflows",
      label: t("add.brings.workflows"),
      icon: Workflow,
      color: "violet",
      items: preview.workflows.map(({ file, event, schedule, ...each }) => ({
        key: `${each.extension ?? ""}/${file}`,
        name: named(each),
        origin: t("add.definedIn", { file }),
        ...(each.extension === null ? toggleOf(`workflow:${file}`) : {}),
        ...(event === null ? {} : { note: t("add.onEvent", { event }) }),
        ...(schedule === null ? {} : { note: saidTime(schedule), tag: t("add.startsAlone") }),
      })),
    },
    {
      id: "events",
      label: t("add.brings.events"),
      icon: Zap,
      color: "amber",
      items: preview.events.map(({ file, ...each }) => ({
        key: `${each.extension ?? ""}/${file}`,
        name: named(each),
        origin: t("add.definedIn", { file }),
        ...(each.extension === null ? toggleOf(`event:${file}`) : {}),
      })),
    },
    {
      id: "hooks",
      label: t("add.brings.hooks"),
      icon: Plug,
      color: "amber",
      items: preview.hooks.map(({ at, before, after }) => {
        const texts = textsOf(at);
        const details = [
          ...(texts?.note ? [t(texts.note)] : []),
          // Those that run before it: it comes after them.
          ...(before.length > 0 ? [t("add.hookAfter", { names: before.join(", ") })] : []),
          ...(after.length > 0 ? [t("add.hookBefore", { names: after.join(", ") })] : []),
        ].join(", ");
        return {
          key: at,
          name: texts ? t(texts.label) : at,
          ...(details === "" ? {} : { note: details }),
        };
      }),
    },
    {
      id: "tables",
      label: t("add.brings.tables"),
      icon: Table2,
      color: "green",
      items: preview.tables.map((name) => {
        const table = preview.renamable.find((each) => each.name === name);
        const columns = table?.columns.length;
        return {
          key: name,
          name,
          code: true,
          ...toggleOf(`table:${table?.original ?? name}`),
          ...(columns === undefined ? {} : { note: t("add.columns", { count: columns }) }),
        };
      }),
    },
    {
      id: "routes",
      label: t("add.brings.routes"),
      icon: ArrowLeftRight,
      color: "blue",
      // Where each answers, under the base address; the ones a route of the project answers first are marked.
      items: preview.routes.map(({ method, path }) => {
        const address = normalRoute(preview.baseAddress ?? "", path);
        const taker = preview.takenRoutes.find(
          (taken) => taken.method === method && taken.path === address,
        );
        return {
          key: `${method} ${path}`,
          name: address,
          ...(preview.globalPrefix === null ? {} : { prefix: normalRoute(preview.globalPrefix) }),
          method,
          code: true,
          ...toggleOf(`route:${method} ${path}`),
          ...(taker === undefined
            ? {}
            : {
                tag: t("add.taken.tag"),
                alert: true,
                note: t("add.taken.note", { file: taker.project.file }),
              }),
        };
      }),
    },
    {
      id: "env",
      label: t("add.brings.env"),
      icon: KeyRound,
      color: "slate",
      items: preview.env.map(({ name }) => ({
        key: name,
        name,
        code: true,
        ...toggleOf(`env:${name}`),
      })),
    },
    {
      id: "otherFiles",
      label: t("add.brings.otherFiles"),
      icon: FileText,
      color: "slate",
      // Only where there are switches: elsewhere the files stay in the folded group below.
      items: (choice === undefined ? [] : (preview.elements ?? []))
        .filter((element) => element.kind === "file")
        .map((element) => ({
          key: element.id,
          name: element.name,
          code: true,
          ...toggleOf(element.id),
        })),
    },
    {
      id: "files",
      folded: true,
      label: t("add.brings.files"),
      icon: FileText,
      color: "slate",
      items: preview.files.map((file) => ({
        key: file.path,
        name: `${t(`add.change.${file.change}`)} ${file.path}`,
        code: true,
        tone: FILE_TONE[file.change],
      })),
    },
    {
      id: "packages",
      label: t("add.brings.packages"),
      icon: Package,
      color: "orange",
      items: preview.dependencies.map((name) => ({ key: name, name, code: true })),
    },
  ];
}

/** What an extension brings to a project, by kind, in the language of the console. */
export function useBringsOf() {
  const { t, i18n } = useTranslation("extensions");
  const { t: creating } = useTranslation("creating");
  const list = (names: string[]) =>
    new Intl.ListFormat(i18n.language, { style: "long", type: "conjunction" }).format(names);
  return (preview: ExtensionPreview, choice?: ElementChoice) =>
    bringsOf(preview, t, (schedule) => cronSaid(schedule, creating, i18n.language), choice, list);
}
