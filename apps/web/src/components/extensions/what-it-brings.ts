import { normalRoute } from "@repo/element-index";
import type { TFunction } from "i18next";
import {
  ArrowLeftRight,
  Blocks,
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
import {
  type RouteChoice,
  useSettledRoutes,
} from "#src/components/extensions/updates/route-access";
import type { FoldGroup } from "#src/components/fold-list";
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

function bringsOf(
  preview: ExtensionPreview,
  t: TFunction<"extensions">,
  saidTime: (schedule: { cron: string; timezone: string }) => string,
  settled: ReturnType<typeof useSettledRoutes>,
): FoldGroup[] {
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
        const columns = preview.renamable.find((table) => table.name === name)?.columns.length;
        return {
          key: name,
          name,
          code: true,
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
      ...settled.foot(preview),
      items: [
        ...preview.routes.map(({ method, path }) => {
          const address = normalRoute(preview.baseAddress ?? "", path);
          const taker = preview.takenRoutes.find(
            (taken) => taken.method === method && taken.path === address,
          );
          const said = settled.of(preview, `${method} ${path}`);
          return {
            key: `${method} ${path}`,
            name: address,
            ...said,
            ...(preview.globalPrefix === null ? {} : { prefix: normalRoute(preview.globalPrefix) }),
            method,
            code: true,
            ...(taker === undefined
              ? {}
              : {
                  tag: t("add.taken.tag"),
                  alert: true,
                  note: [t("add.taken.note", { file: taker.project.file }), said.note ?? []]
                    .flat()
                    .join(" "),
                }),
          };
        }),
        ...settled.others(preview),
      ],
    },
    {
      id: "blocks",
      label: t("add.brings.blocks"),
      icon: Blocks,
      color: "sky",
      items: preview.blocks.map(({ name, category }) => ({
        key: name,
        name,
        note: category,
      })),
    },
    {
      id: "env",
      label: t("add.brings.env"),
      icon: KeyRound,
      color: "slate",
      items: preview.env.map(({ name }) => ({ key: name, name, code: true })),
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

/** One line of the list, by the kind it is under and its key: what a pane beside the list shows. */
export type Picked = { group: string; key: string };

/**
 * What an extension brings to a project, by kind, in the language of the console. With a `pick`,
 * each line can be chosen and the chosen one is marked (the tab of an extension has a pane beside).
 */
export function useBringsOf(
  choice?: RouteChoice,
  pick?: { value: Picked | undefined; onPick: (to: Picked) => void },
) {
  const { t, i18n } = useTranslation("extensions");
  const { t: creating } = useTranslation("creating");
  const settled = useSettledRoutes(choice);
  return (preview: ExtensionPreview) => {
    const groups = bringsOf(
      preview,
      t,
      (schedule) => cronSaid(schedule, creating, i18n.language),
      settled,
    );
    if (pick === undefined) return groups;
    return groups.map((group) => ({
      ...group,
      items: group.items.map((item) => ({
        ...item,
        selected: pick.value?.group === group.id && pick.value.key === item.key,
        onSelect: () => pick.onPick({ group: group.id, key: item.key }),
      })),
    }));
  };
}
